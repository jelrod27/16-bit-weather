/** @jest-environment node */

import { NextRequest } from 'next/server'
import { DELETE, POST } from '@/app/api/push/subscribe/route'
import { findGuestByManageToken } from '@/lib/services/guest-alert-subscribers'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true, headers: {} }),
}))
jest.mock('@/lib/push/vapid', () => ({
  getVapidPublicKey: () => 'configured',
}))
jest.mock('@/lib/supabase/service-role-client', () => ({
  createServiceRoleSupabaseClient: jest.fn(),
}))
jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}))
jest.mock('@/lib/services/guest-alert-subscribers', () => ({
  findGuestByManageToken: jest.fn(),
}))

interface PushRow {
  endpoint: string
  user_id: string | null
  guest_subscriber_id: string | null
  p256dh: string
  auth: string
}

function createPushStore() {
  const rows = new Map<string, PushRow>()
  const client = {
    from: (table: string) => {
      if (table !== 'push_subscriptions') throw new Error(`Unexpected table ${table}`)
      return {
        upsert: async (row: PushRow) => {
          rows.set(row.endpoint, { ...row })
          return { error: null }
        },
        delete: () => {
          const filters: Array<(row: PushRow) => boolean> = []
          const query = {
            eq: (key: keyof PushRow, value: string) => {
              filters.push((row) => row[key] === value)
              return query
            },
            then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
              const run = async () => {
                for (const [endpoint, row] of rows.entries()) {
                  if (filters.every((fn) => fn(row))) {
                    rows.delete(endpoint)
                  }
                }
                return { error: null }
              }
              return run().then(resolve, reject)
            },
          }
          return query
        },
      }
    },
  }
  return { rows, client: client as never }
}

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-token-1'

describe('Web Push server registration lifecycle (#744)', () => {
  let currentUserId: string | null = 'user-a'
  let store: ReturnType<typeof createPushStore>

  beforeEach(() => {
    jest.clearAllMocks()
    currentUserId = 'user-a'
    store = createPushStore()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(store.client)
    jest.mocked(createServerSupabaseClient).mockImplementation(async () => ({
      auth: {
        getUser: async () => ({
          data: { user: currentUserId ? { id: currentUserId } : null },
        }),
      },
    }) as never)
  })

  function subscribe(body: Record<string, unknown>) {
    return POST(
      new NextRequest('https://www.16bitweather.co/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    )
  }

  function unsubscribe(body: Record<string, unknown>) {
    return DELETE(
      new NextRequest('https://www.16bitweather.co/api/push/subscribe', {
        method: 'DELETE',
        body: JSON.stringify(body),
      }),
    )
  }

  it('creates and refreshes keys on repeat registrations without duplicating the device row', async () => {
    const first = await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-v1-key', auth: 'auth-v1-key' },
    })
    expect(first.status).toBe(200)
    expect(store.rows.size).toBe(1)
    expect(store.rows.get(ENDPOINT)).toEqual({
      endpoint: ENDPOINT,
      user_id: 'user-a',
      guest_subscriber_id: null,
      p256dh: 'p256dh-v1-key',
      auth: 'auth-v1-key',
    })

    const repeat = await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-v2-key', auth: 'auth-v2-key' },
    })
    expect(repeat.status).toBe(200)
    expect(store.rows.size).toBe(1)
    expect(store.rows.get(ENDPOINT)).toEqual({
      endpoint: ENDPOINT,
      user_id: 'user-a',
      guest_subscriber_id: null,
      p256dh: 'p256dh-v2-key',
      auth: 'auth-v2-key',
    })
  })

  it('reassigns the device endpoint cleanly across signed-in and verified guest account changes', async () => {
    await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-a-key', auth: 'auth-a-key' },
    })
    expect(store.rows.get(ENDPOINT)?.user_id).toBe('user-a')

    currentUserId = 'user-b'
    const switchUser = await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-b-key', auth: 'auth-b-key' },
    })
    expect(switchUser.status).toBe(200)
    expect(store.rows.get(ENDPOINT)).toMatchObject({
      user_id: 'user-b',
      guest_subscriber_id: null,
    })

    jest.mocked(findGuestByManageToken).mockResolvedValueOnce({
      id: 'guest-1',
      email: 'guest@example.invalid',
      latitude: 39.74,
      longitude: -104.99,
      locationLabel: 'Denver, CO',
      enabled: true,
      verifiedAt: '2026-11-01T00:00:00Z',
      notifyTornado: true,
      notifySevereThunderstorm: true,
      notifyFlashFlood: true,
      notifyUpgrades: true,
    })
    const switchGuest = await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-g-key', auth: 'auth-g-key' },
      guestToken: 'guest-manage-token-123456',
    })
    expect(switchGuest.status).toBe(200)
    expect(store.rows.get(ENDPOINT)).toMatchObject({
      user_id: null,
      guest_subscriber_id: 'guest-1',
    })

    currentUserId = 'user-a'
    const backToUser = await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-a2-key', auth: 'auth-a2-key' },
    })
    expect(backToUser.status).toBe(200)
    expect(store.rows.get(ENDPOINT)).toMatchObject({
      user_id: 'user-a',
      guest_subscriber_id: null,
    })
  })

  it('rejects push registration for an unverified guest subscriber', async () => {
    jest.mocked(findGuestByManageToken).mockResolvedValueOnce({
      id: 'guest-unverified',
      email: 'pending@example.invalid',
      latitude: 39.74,
      longitude: -104.99,
      locationLabel: 'Denver, CO',
      enabled: true,
      verifiedAt: null,
      notifyTornado: true,
      notifySevereThunderstorm: true,
      notifyFlashFlood: true,
      notifyUpgrades: true,
    })

    const res = await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-key-1234', auth: 'auth-key-1234' },
      guestToken: 'pending-manage-token-123456',
    })
    expect(res.status).toBe(403)
    expect(store.rows.size).toBe(0)
  })

  it('scopes DELETE /api/push/subscribe to the owning user', async () => {
    await subscribe({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256dh-a-key', auth: 'auth-a-key' },
    })

    currentUserId = 'user-b'
    expect((await unsubscribe({ endpoint: ENDPOINT })).status).toBe(200)
    expect(store.rows.size).toBe(1)

    currentUserId = 'user-a'
    expect((await unsubscribe({ endpoint: ENDPOINT })).status).toBe(200)
    expect(store.rows.size).toBe(0)
  })
})
