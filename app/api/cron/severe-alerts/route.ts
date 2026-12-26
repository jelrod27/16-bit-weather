import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { withCronMonitor } from '@/lib/cron/with-cron-monitor'
import { verifyCronBearer } from '@/lib/cron/verify-cron-auth'
import { deliverSevereAlertEmail } from '@/lib/services/severe-alert-email-delivery'
import { deliverGuestSevereAlertEmail } from '@/lib/services/guest-alert-email-delivery'
import { runSevereAlertMonitor } from '@/lib/services/severe-alert-monitor'
import { deliverPhaseChannel } from '@/lib/services/severe-alert-monitor-shared'
import type { MonitorNewAlert, MonitorNewGuestAlert } from '@/lib/services/severe-alert-types'
import { sendSeverePushNotifications } from '@/lib/push/send'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 55

export async function GET(request: NextRequest) {
  return withApiRoute(request, async () => {
    const auth = verifyCronBearer(request)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status })
    }

    return withCronMonitor('severe-alerts', async () => {
      const supabase = createServiceRoleSupabaseClient()
      if (!supabase) {
        return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
      }

      try {
        let emailsSent = 0
        let emailsFailed = 0
        let emailsSkipped = 0
        let pushesFailed = 0
        let pushesRetired = 0
        let pushPartial = 0

        const notify = async (item: MonitorNewAlert | MonitorNewGuestAlert) => {
          let failedDevices = 0
          const [email, push] = await Promise.all([
            deliverPhaseChannel(supabase, item, {
              channel: 'email',
              send: () => 'subscription' in item
                ? deliverSevereAlertEmail(supabase, item)
                : deliverGuestSevereAlertEmail(supabase, item),
            }),
            deliverPhaseChannel(supabase, item, {
              channel: 'push',
              send: async () => {
                const result = await sendSeverePushNotifications(
                  supabase,
                  'subscription' in item
                    ? { userId: item.subscription.user_id }
                    : { guestSubscriberId: item.subscriber.id },
                  item.payload,
                )
                failedDevices = result.failed
                pushesRetired += result.retired
                return result
              },
            }),
          ])
          if (email === 'sent') emailsSent += 1
          if (email === 'skipped') emailsSkipped += 1
          if (email === 'failed') emailsFailed += 1
          if (push === 'partial') pushPartial += 1
          pushesFailed += push === 'failed' ? Math.max(1, failedDevices) : failedDevices
        }

        const result = await runSevereAlertMonitor(supabase, {
          onNewAlert: notify,
          onNewGuestAlert: notify,
        })

        const success = result.errors.length === 0 && emailsFailed === 0 && pushesFailed === 0
        return NextResponse.json({
          success,
          timestamp: new Date().toISOString(),
          emailsSent,
          emailsSkipped,
          emailsFailed,
          pushesFailed,
          pushesRetired,
          pushPartial,
          ...result,
        }, { status: success ? 200 : 503 })
      } catch (error) {
        logRouteError('cron/severe-alerts', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
      }
    })
  }, { rateLimit: false, context: 'cron/severe-alerts' })
}
