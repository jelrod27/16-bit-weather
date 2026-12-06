/** @jest-environment node */

import { NextRequest } from 'next/server'
import { POST as verifyPost } from '@/app/api/alerts/guest-verify/route'
import { hashGuestToken } from '@/lib/alerts/guest-tokens'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true, headers: {} }),
}))
jest.mock('@/lib/supabase/service-role-client', () => ({
  createServiceRoleSupabaseClient: jest.fn(),
}))

type Row = Record<string, unknown>

function createGuestDb(initial: Partial<Row> = {}) {
  const state = {
    row: {
      id: 'guest-verify-1',
      email: 'reader@example.invalid',
      latitude: 39.74,
      longitude: -104.99,
      location_label: 'Denver, CO',
      enabled: true,
      verified_at: null,
      manage_token_hash: 'manage-hash-1',
      verify_token_hash: hashGuestToken('valid-verify-token-123456'),
      verify_token_expires_at: '2099-01-02T00:00:00.000Z',
      notify_tornado: true,
      notify_severe_thunderstorm: true,
      notify_flash_flood: true,
      notify_upgrades: true,
      ...initial,
    } as Row,
  }

  function from() {
    const predicates: Array<(row: Row) => boolean> = []
    let payload: Row | null = null
    const query = {
      select: () => query,
      update: (value: Row) => {
        payload = value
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
      gt: (key: string, value: string) => {
        predicates.push((row) => typeof row[key] === 'string' && row[key] > value)
        return query
      },
      maybeSingle: async () => {
        const matches = predicates.every((predicate) => predicate(state.row))
        if (payload) {
          if (matches) state.row = { ...state.row, ...payload }
          return { data: matches ? { ...state.row } : null, error: null }
        }
        return { data: matches ? { ...state.row } : null, error: null }
      },
    }
    return query
  }

  return { state, client: { from } as never }
}

describe('POST /api/alerts/guest-verify (#742)', () => {
  const prevSecret = process.env.BITWATCH_MANAGE_SECRET

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.BITWATCH_MANAGE_SECRET = 'test-manage-secret'
  })

  afterAll(() => {
    if (prevSecret === undefined) delete process.env.BITWATCH_MANAGE_SECRET
    else process.env.BITWATCH_MANAGE_SECRET = prevSecret
  })

  it('confirms a pending subscriber once and rejects replay with 409', async () => {
    const db = createGuestDb()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const first = await verifyPost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-verify', {
        method: 'POST',
        body: JSON.stringify({ token: 'valid-verify-token-123456' }),
      }),
    )
    expect(first.status).toBe(200)
    const firstBody = await first.json()
    expect(firstBody.ok).toBe(true)
    expect(firstBody.locationLabel).toBe('Denver, CO')
    expect(firstBody.managePath).toMatch(/^\/alerts\/manage\?token=g1\..*&verified=1$/)
    expect(db.state.row.verified_at).not.toBeNull()
    expect(db.state.row.verify_token_hash).toBeNull()

    const replay = await verifyPost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-verify', {
        method: 'POST',
        body: JSON.stringify({ token: 'valid-verify-token-123456' }),
      }),
    )
    expect(replay.status).toBe(409)
    expect(await replay.json()).toEqual({
      error:
        'This confirmation link has already been used, replaced by a newer request, or is invalid.',
    })
  })

  it('returns 410 when a token is expired', async () => {
    const db = createGuestDb({ verify_token_expires_at: '2020-01-01T00:00:00.000Z' })
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const response = await verifyPost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-verify', {
        method: 'POST',
        body: JSON.stringify({ token: 'valid-verify-token-123456' }),
      }),
    )
    expect(response.status).toBe(410)
    expect(await response.json()).toEqual({
      error: 'This confirmation link has expired. Request a new confirmation from Bitwatch.',
    })
  })

  it('rejects short or malformed tokens with 400', async () => {
    const db = createGuestDb()
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(db.client)

    const response = await verifyPost(
      new NextRequest('https://www.16bitweather.co/api/alerts/guest-verify', {
        method: 'POST',
        body: JSON.stringify({ token: 'short' }),
      }),
    )
    expect(response.status).toBe(400)
  })
})
