/** @jest-environment node */

import { NextRequest } from 'next/server'
import { POST as subscribePost } from '@/app/api/alerts/guest-subscribe/route'
import { GET as manageGet } from '@/app/api/alerts/guest-manage/route'
import { hashGuestToken, signGuestManageToken } from '@/lib/alerts/guest-tokens'
import {
  findGuestByManageToken,
  GuestSubscriberConflictError,
  restoreGuestManageTokenHash,
  upsertGuestSubscriber,
} from '@/lib/services/guest-alert-subscribers'
import { sendGuestManageEmail, sendGuestVerifyEmail } from '@/lib/services/guest-alert-email'
import { logRouteError } from '@/lib/error-utils'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'

jest.mock('@/lib/error-utils', () => ({
  logRouteError: jest.fn(),
}))

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true, headers: {} }),
}))
jest.mock('@/lib/security/turnstile', () => ({
  requestIp: () => '203.0.113.1',
  verifyTurnstileToken: async () => true,
}))
jest.mock('@/lib/supabase/service-role-client', () => ({
  createServiceRoleSupabaseClient: jest.fn(),
}))
jest.mock('@/lib/services/guest-alert-email', () => ({
  sendGuestVerifyEmail: jest.fn(),
  sendGuestManageEmail: jest.fn(),
}))

type Row = Record<string, unknown>

function createStatefulGuestDb(initial: Partial<Row> = {}) {
  const state = {
    row: {
      id: 'g1',
      email: 'a@example.com',
      latitude: 39.74,
      longitude: -104.99,
      location_label: 'Denver, CO',
      enabled: true,
      verified_at: '2026-01-01T00:00:00Z',
      manage_token_hash: hashGuestToken('original-manage-token-123456'),
      notify_tornado: true,
      notify_severe_thunderstorm: true,
      notify_flash_flood: true,
      notify_upgrades: true,
      ...initial,
    } as Row | null,
    updates: [] as Row[],
  }

  function from() {
    const predicates: Array<(row: Row) => boolean> = []
    let payload: Row | null = null
    let isDelete = false
    const query = {
      select: () => query,
      update: (row: Row) => {
        payload = row
        state.updates.push(row)
        return query
      },
      delete: () => {
        isDelete = true
        return query
      },
      eq: (key: string, value: unknown) => {
        predicates.push((row) => row[key] === value)
        return query
      },
      is: (key: string, value: unknown) => {
        predicates.push((row) => row[key] === value)
        return query
      },
      maybeSingle: async () => {
        const matches = state.row !== null && predicates.every((predicate) => predicate(state.row!))
        if (payload) {
          if (matches && state.row) {
            state.row = { ...state.row, ...payload }
            return { data: { ...state.row }, error: null }
          }
          return { data: null, error: null }
        }
        return { data: matches && state.row ? { ...state.row } : null, error: null }
      },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        const run = async () => {
          const matches = state.row !== null && predicates.every((predicate) => predicate(state.row!))
          if (isDelete && matches) state.row = null
          return { error: null }
        }
        return run().then(resolve, reject)
      },
    }
    return query
  }

  const rpc = jest.fn().mockResolvedValue({ data: true, error: null })
  return { state, rpc, client: { from, rpc } as never }
}

describe('upsertGuestSubscriber and manage-link recovery lifecycle (#743)', () => {
  const prevSecret = process.env.BITWATCH_MANAGE_SECRET

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.BITWATCH_MANAGE_SECRET = 'test-manage-secret'
    jest.mocked(sendGuestManageEmail).mockResolvedValue({ sent: true })
    jest.mocked(sendGuestVerifyEmail).mockResolvedValue({ sent: true })
  })

  afterAll(() => {
    if (prevSecret === undefined) delete process.env.BITWATCH_MANAGE_SECRET
    else process.env.BITWATCH_MANAGE_SECRET = prevSecret
  })

  it('does not move a verified pin from the public subscribe path', async () => {
    const db = createStatefulGuestDb()

    const result = await upsertGuestSubscriber(db.client, {
      email: 'a@example.com',
      latitude: 32.78,
      longitude: -96.8,
      locationLabel: 'Dallas, TX',
    })

    expect(result.alreadyVerified).toBe(true)
    expect(result.subscriber.latitude).toBe(39.74)
    expect(result.subscriber.locationLabel).toBe('Denver, CO')
    expect(db.state.updates[0]).not.toHaveProperty('latitude')
    expect(db.state.updates[0]).not.toHaveProperty('location_label')
    expect(db.state.updates[0]).toEqual(expect.objectContaining({ manage_token_hash: expect.any(String) }))
  })

  it('reissues a working opaque manage link, revokes the previous opaque link, and keeps signed alert links working until deletion', async () => {
    const db = createStatefulGuestDb()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const signedAlertToken = signGuestManageToken('g1', 'test-manage-secret')!
    expect(await findGuestByManageToken(db.client, 'original-manage-token-123456')).not.toBeNull()

    const response = await subscribePost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-subscribe', {
        method: 'POST',
        body: JSON.stringify({
          email: 'a@example.com',
          lat: 32.78,
          lon: -96.8,
          locationLabel: 'Dallas, TX',
        }),
      }),
    )
    expect(response.status).toBe(200)
    expect(sendGuestManageEmail).toHaveBeenCalledTimes(1)

    const reissuedToken = jest.mocked(sendGuestManageEmail).mock.calls[0][0].manageToken
    expect(reissuedToken).not.toBe('original-manage-token-123456')

    // New opaque token works; previous opaque token is revoked.
    const newRes = await manageGet(
      new NextRequest(`https://www.16bitweather.co/api/alerts/guest-manage?token=${encodeURIComponent(reissuedToken)}`),
    )
    expect(newRes.status).toBe(200)
    expect(await newRes.json()).toMatchObject({
      ok: true,
      subscriber: { locationLabel: 'Denver, CO', verified: true },
    })

    const oldRes = await manageGet(
      new NextRequest(
        `https://www.16bitweather.co/api/alerts/guest-manage?token=${encodeURIComponent('original-manage-token-123456')}`,
      ),
    )
    expect(oldRes.status).toBe(404)

    // Signed alert-email manage link continues working until the subscriber deletes the pin.
    const signedRes = await manageGet(
      new NextRequest(`https://www.16bitweather.co/api/alerts/guest-manage?token=${encodeURIComponent(signedAlertToken)}`),
    )
    expect(signedRes.status).toBe(200)

    db.state.row = null
    const afterDeleteRes = await manageGet(
      new NextRequest(`https://www.16bitweather.co/api/alerts/guest-manage?token=${encodeURIComponent(signedAlertToken)}`),
    )
    expect(afterDeleteRes.status).toBe(404)
  })

  it('restores the previous manage link when recovery mail delivery fails and avoids exposing internal errors', async () => {
    const db = createStatefulGuestDb()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)
    jest.mocked(sendGuestManageEmail).mockResolvedValueOnce({
      sent: false,
      reason: 'Resend 503 upstream failure',
    })

    const response = await subscribePost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-subscribe', {
        method: 'POST',
        body: JSON.stringify({
          email: 'a@example.com',
          lat: 39.74,
          lon: -104.99,
          locationLabel: 'Denver, CO',
        }),
      }),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'Could not send Bitwatch email' })

    const unsentToken = jest.mocked(sendGuestManageEmail).mock.calls[0][0].manageToken
    // Previous manage link must still work; the unsent token must not.
    expect(await findGuestByManageToken(db.client, 'original-manage-token-123456')).not.toBeNull()
    expect(await findGuestByManageToken(db.client, unsentToken)).toBeNull()
  })

  it('reports rollback exceptions via logRouteError while returning the generic 502 error', async () => {
    const db = createStatefulGuestDb()
    let updateCalls = 0
    const failingRollbackClient = {
      rpc: db.rpc,
      from: () => {
        const inner = (db.client as { from: () => Record<string, unknown> }).from()
        const origUpdate = inner.update as (row: Row) => unknown
        inner.update = (row: Row) => {
          updateCalls += 1
          if (updateCalls === 2) {
            return {
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({ data: null, error: { message: 'db write timeout' } }),
                  }),
                }),
              }),
            }
          }
          return origUpdate(row)
        }
        return inner
      },
    }
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(failingRollbackClient as never)
    jest.mocked(sendGuestManageEmail).mockResolvedValueOnce({ sent: false, reason: 'Resend 503' })

    const response = await subscribePost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-subscribe', {
        method: 'POST',
        body: JSON.stringify({
          email: 'a@example.com',
          lat: 39.74,
          lon: -104.99,
          locationLabel: 'Denver, CO',
        }),
      }),
    )

    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'Could not send Bitwatch email' })
    expect(logRouteError).toHaveBeenCalledWith(
      'alerts/guest-subscribe rollback',
      expect.any(Error),
    )
  })

  it('does not let a failed rollback clobber a newer concurrent manage-link reissue', async () => {
    const db = createStatefulGuestDb({
      manage_token_hash: hashGuestToken('newer-reissued-token-123456'),
    })

    const restored = await restoreGuestManageTokenHash(
      db.client,
      'g1',
      'stale-failed-token-123456',
      hashGuestToken('original-manage-token-123456'),
    )

    expect(restored).toBe(false)
    expect(db.state.row?.manage_token_hash).toBe(hashGuestToken('newer-reissued-token-123456'))
  })

  it('throws GuestSubscriberConflictError when verified manage-token CAS loses a race', async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'g1',
                email: 'a@example.com',
                latitude: 39.74,
                longitude: -104.99,
                location_label: 'Denver, CO',
                enabled: true,
                verified_at: '2026-01-01T00:00:00Z',
                manage_token_hash: 'stale-hash',
              },
              error: null,
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }),
      }),
    }

    await expect(
      upsertGuestSubscriber(supabase as never, {
        email: 'a@example.com',
        latitude: 39.74,
        longitude: -104.99,
        locationLabel: 'Denver, CO',
      }),
    ).rejects.toBeInstanceOf(GuestSubscriberConflictError)
  })
})
