import { NextResponse } from 'next/server'
import { withApiRoute } from '@/lib/api/with-api-route'
import { verifyCronBearer } from '@/lib/cron/verify-cron-auth'
import { logRouteError } from '@/lib/error-utils'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { ACTIVITY_VERSION, INTERVAL, isCurrentAlertTime, MAX_ALERT_AGE_MS } from '@/lib/warnings/activity'
import type { NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 20

/** Check actual outputs independently of ingest and database cron check-ins. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async () => {
    const auth = verifyCronBearer(request)
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status })
    const db = createServiceRoleSupabaseClient({ timeoutMs: 5000 })
    if (!db) throw new Error('Warning health database unavailable')

    // An eligible ingest may still be captured for three minutes after bucket close.
    const now = Date.now()
    const end = Math.floor((now - MAX_ALERT_AGE_MS) / INTERVAL) * INTERVAL
    const expected = [end - 2 * INTERVAL, end - INTERVAL]
    const [state, history] = await Promise.all([
      db.from('bitwatch_ingest_state').select('last_success_at').eq('id', 'nws-alerts').maybeSingle<{ last_success_at: string | null }>(),
      db.from('us_alert_activity').select('bucket,quality').eq('version', ACTIVITY_VERSION)
        .gte('bucket', new Date(expected[0]).toISOString()).lt('bucket', new Date(end).toISOString())
        .overrideTypes<Array<{ bucket: string; quality: string }>, { merge: false }>(),
    ])
    if (state.error || history.error || !history.data) throw new Error('Warning health check failed')

    const stalled = !isCurrentAlertTime(state.data?.last_success_at, now)
    const samples = new Map(history.data.map(row => [Date.parse(row.bucket), row.quality]))
    const missing = expected.filter(at => !samples.has(at)).map(at => new Date(at).toISOString())
    const incomplete = expected.filter(at => samples.get(at) === 'incomplete').length
    if (stalled || missing.length || incomplete === expected.length) {
      logRouteError('cron/bitwatch-health', new Error('Warning publication interrupted'), {
        stalled, missing, incomplete,
      })
      return NextResponse.json({ error: 'Warning publication interrupted' }, { status: 503 })
    }
    return NextResponse.json({ success: true, incomplete })
  }, { rateLimit: false, context: 'cron/bitwatch-health' })
}
