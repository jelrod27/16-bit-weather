import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { activityMode } from '@/lib/warnings/activity-mode'
import { ACTIVITY_VERSION, INTERVAL, summarizeHistory } from '@/lib/warnings/activity'

export async function GET(request: NextRequest) {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    if (await activityMode() !== 'full') throw new ApiError(503, 'Alert history unavailable')
    const client = createServiceRoleSupabaseClient()
    if (!client) throw new ApiError(503, 'Alert history unavailable')
    const now = Date.now()
    const read = (columns: string, intervals: number) => client.from('us_alert_activity').select(columns)
      .eq('version', ACTIVITY_VERSION).eq('quality', 'verified')
      .gte('bucket', new Date(now - intervals * INTERVAL).toISOString())
      .order('bucket', { ascending: false })
    // Only the last hour needs event fingerprints. Never send them to a browser.
    const [counts, recent] = await Promise.all([
      read('bucket,warnings', 290), read('bucket,members:metrics->members', 15),
    ])
    if (counts.error || recent.error) throw new ApiError(503, 'Alert history unavailable')
    const membership = new Map((recent.data as unknown as { bucket: string; members: Record<string, string> }[])
      .map(r => [r.bucket, r.members]))
    const rows = (counts.data as unknown as { bucket: string; warnings: number }[]).map(r =>
      ({ ...r, members: membership.get(r.bucket) }))
    return NextResponse.json({ history: summarizeHistory(rows, now) },
      { headers: { ...rateLimitHeaders, 'Cache-Control': 'private, max-age=30' } })
  }, { context: 'US alert history' })
}
