import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { ACTIVITY_VERSION } from './activity'

const SHADOW_MS = 7 * 24 * 60 * 60 * 1000
type ActivityMode = 'shadow' | 'summary' | 'full'

// Ingest runs independently. Only an explicit production release needs a read.
export async function activityMode(): Promise<ActivityMode> {
  const requested = process.env.US_ALERT_ACTIVITY_MODE
  const production = process.env.VERCEL_ENV === 'production' ||
    (!process.env.VERCEL_ENV && process.env.NODE_ENV === 'production')
  if (requested === 'shadow') return 'shadow'
  if (!production) return requested === 'summary' ? 'summary' : 'full'
  if (requested !== 'summary' && requested !== 'full') return 'shadow'

  try {
    const client = createServiceRoleSupabaseClient({ timeoutMs: 1500 })
    if (!client) return 'shadow'
    // Capture time excludes the partial first bucket and pre-deploy baselines.
    const { data, error } = await client.from('us_alert_activity')
      .select('captured_at')
      .eq('version', ACTIVITY_VERSION)
      .eq('quality', 'verified')
      .order('captured_at', { ascending: true })
      .limit(1)
      .maybeSingle<{ captured_at: string }>()
    if (!error && data && Date.now() - Date.parse(data.captured_at) >= SHADOW_MS) return requested
  } catch {
    // A history outage must never block local instructions or the national list.
  }
  return 'shadow'
}
