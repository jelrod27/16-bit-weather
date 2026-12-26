/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/cron/severe-alerts/route'
import { sendSeverePushNotifications } from '@/lib/push/send'
import { fetchEnabledGuestSubscribers } from '@/lib/services/guest-alert-subscribers'
import { sendSevereAlertEmail } from '@/lib/services/severe-alert-email-service'
import { runSevereAlertMonitor } from '@/lib/services/severe-alert-monitor'
import { fetchEnabledSevereSubscriptions } from '@/lib/services/severe-alert-subscriptions'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'

jest.mock('@/lib/cron/verify-cron-auth', () => ({ verifyCronBearer: () => ({ ok: true }) }))
jest.mock('@/lib/supabase/service-role-client', () => ({ createServiceRoleSupabaseClient: jest.fn() }))
jest.mock('@/lib/services/severe-alert-subscriptions', () => ({ fetchEnabledSevereSubscriptions: jest.fn() }))
jest.mock('@/lib/services/guest-alert-subscribers', () => ({ fetchEnabledGuestSubscribers: jest.fn() }))
jest.mock('@/lib/services/severe-alert-email-service', () => ({ sendSevereAlertEmail: jest.fn() }))
jest.mock('@/lib/push/send', () => ({ sendSeverePushNotifications: jest.fn() }))
jest.mock('@/lib/bitwatch/ingest', () => ({
  loadCanonicalActiveAlerts: async () => ({
    freshness: 'fresh',
    alerts: [{
      id: 'warning', event: 'Tornado Warning', headline: 'Tornado Warning',
      severity: 'Extreme', urgency: 'Immediate', expires: '2099-01-01T00:00:00Z',
      geometry: { type: 'Polygon', coordinates: [[[-105, 39], [-104, 39], [-104, 40], [-105, 40], [-105, 39]]] },
    }],
  }),
}))

const pin = { id: 'sub', latitude: 39.5, longitude: -104.5, locationLabel: 'Denver' }
const email = jest.mocked(sendSevereAlertEmail)
const push = jest.mocked(sendSeverePushNotifications)

function database(options: { duplicate?: string; emailWriteError?: boolean; acceptanceError?: boolean } = {}) {
  const accepted: string[] = []
  const claims: string[] = []
  const client = {
    auth: { admin: { getUserById: async () => ({
      data: { user: { email_confirmed_at: '2026-01-01', email: 'user@example.org' } },
    }) } },
    from: (table: string) => ({
      select: () => ({ in: async () => ({ data: [], error: null }) }),
      upsert: async () => ({ error: null }),
      insert: (row: { channel?: string }) => ({ select: () => ({
        single: async () => {
          if (table === 'bitwatch_deliveries' && row.channel) {
            claims.push(row.channel)
            if (options.duplicate === row.channel) return { error: { code: '23505' } }
          }
          return { data: { id: row.channel ?? 'inbox-id' } }
        },
      }) }),
      update: (values: { provider_accepted_at?: string; email_sent_at?: string }) => ({
        eq: async (_key: string, id: string) => {
          if (table === 'bitwatch_deliveries' && values.provider_accepted_at) {
            if (options.acceptanceError) throw new Error('outbox update unavailable')
            accepted.push(id)
          }
          if (values.email_sent_at && options.emailWriteError) return { error: { message: 'write failed' } }
          return { error: null }
        },
      }),
    }),
  }
  jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(client as never)
  return { client, claims, accepted }
}

async function runCron(status = 200) {
  const response = await GET(new NextRequest('https://example.org/api/cron/severe-alerts'))
  expect(response.status).toBe(status)
  return response.json()
}

describe.each(['account', 'guest'])('severe alert delivery for %s', (kind) => {
  const inbox = kind === 'account' ? ['in_app'] : []

  beforeEach(() => {
    jest.resetAllMocks()
    ;(fetchEnabledSevereSubscriptions as jest.Mock).mockResolvedValue(
      kind === 'account' ? [{ ...pin, user_id: 'user', saved_location_id: 'place' }] : [],
    )
    ;(fetchEnabledGuestSubscribers as jest.Mock).mockResolvedValue(
      kind === 'guest' ? [{ ...pin, email: 'guest@example.org' }] : [],
    )
    email.mockResolvedValue({ sent: true })
    push.mockResolvedValue({ sent: 1, failed: 0, retired: 0, skipped: false })
  })

  it('records each acceptance only after the corresponding provider responds', async () => {
    const { accepted, claims } = database()
    const premature: string[] = []
    email.mockImplementationOnce(async () => {
      if (accepted.includes('email')) premature.push('email')
      return { sent: true }
    })
    push.mockImplementationOnce(async () => {
      if (accepted.includes('push')) premature.push('push')
      return { sent: 1, failed: 0, retired: 0, skipped: false }
    })
    expect(await runCron()).toMatchObject({ emailsSent: 1, errors: [] })
    expect(premature).toEqual([])
    expect(claims.sort()).toEqual([...inbox, 'email', 'push'].sort())
    expect(accepted.sort()).toEqual(claims)
  })

  it('leaves failed email and skipped push unaccepted', async () => {
    const { accepted } = database()
    email.mockResolvedValueOnce({ sent: false })
    push.mockResolvedValueOnce({ sent: 0, failed: 0, retired: 0, skipped: true })
    expect(await runCron(503)).toMatchObject({ emailsFailed: 1 })
    expect(accepted).toEqual(inbox)
  })

  it('does not mark a rejected push as accepted or lose the successful email', async () => {
    const { accepted } = database()
    push.mockResolvedValueOnce({ sent: 0, failed: 1, retired: 0, skipped: false })
    expect(await runCron(503)).toMatchObject({ pushesFailed: 1, pushPartial: 0 })
    expect(accepted.sort()).toEqual([...inbox, 'email'].sort())
  })

  it('still sends push when email throws and records partial device acceptance', async () => {
    const { accepted } = database()
    email.mockRejectedValueOnce(new Error('email unavailable'))
    push.mockResolvedValueOnce({ sent: 1, failed: 1, retired: 0, skipped: false })
    const result = await runCron(503)
    expect(push).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ emailsFailed: 1, pushPartial: 1 })
    expect(accepted.sort()).toEqual([...inbox, 'push'].sort())
  })

  it('does not resend an already claimed channel while sending the other', async () => {
    const { accepted } = database({ duplicate: 'email' })
    await runCron()
    expect(email).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledTimes(1)
    expect(accepted.sort()).toEqual([...inbox, 'push'].sort())
  })

  it('preserves provider acceptance when the secondary email receipt write fails', async () => {
    const { accepted } = database({ emailWriteError: true })
    expect(await runCron()).toMatchObject({ emailsSent: 1, emailsFailed: 0 })
    expect(accepted).toContain('email')
  })

  it('does not let an outbox receipt write failure suppress either provider', async () => {
    database({ acceptanceError: true })
    const result = await runCron()
    expect(email).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledTimes(1)
    expect(result.emailsSent).toBe(1)
  })

  it('records only an actual inbox delivery when there are no hooks', async () => {
    const { client, accepted, claims } = database()
    const result = await runSevereAlertMonitor(client as never)
    expect(result.errors).toEqual([])
    expect(claims).toEqual(inbox)
    expect(accepted).toEqual(inbox)
  })
})
