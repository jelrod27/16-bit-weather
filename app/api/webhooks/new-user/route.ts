import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { parseProfileInsertPayload, verifyWebhookSecret } from './profile-insert'
import { notifyNewRegistration } from '@/lib/services/admin-notify-service'
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  return withApiRoute(request, async () => {
  const webhookSecret = process.env.SUPABASE_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.error('[webhooks/new-user] SUPABASE_WEBHOOK_SECRET not configured')
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 })
  }

  if (!verifyWebhookSecret(request, webhookSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const parsed = parseProfileInsertPayload(body)
  if (parsed.status === 'skip') {
    return NextResponse.json({ ok: true, skipped: true, reason: 'Not a profiles INSERT event' })
  }
  if (parsed.status === 'invalid') {
    return NextResponse.json({ error: parsed.message }, { status: 400 })
  }

  try {
    const results = await notifyNewRegistration(parsed.registration)

    const anySent = results.email.sent || results.slack.sent || results.discord.sent
    if (!anySent) {
      console.warn('[webhooks/new-user] No notification channels configured or all failed', results)
    }

    return NextResponse.json({
      ok: true,
      userId: parsed.registration.userId,
      notifications: results,
    })
  } catch (error) {
    logRouteError('webhooks/new-user', error)
    return NextResponse.json({ error: 'Failed to send notifications' }, { status: 500 })
  }
  }, { rateLimit: false, context: 'webhooks/new-user' })
}
