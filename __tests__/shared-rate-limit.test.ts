/** @jest-environment node */

import { NextRequest, NextResponse } from 'next/server'
import { withApiRoute } from '@/lib/api/with-api-route'
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { getServerUser } from '@/lib/supabase/server'
import type * as ServiceRoleModule from '@/lib/supabase/service-role-client'

jest.mock('@/lib/supabase/server', () => ({ getServerUser: jest.fn() }))
jest.mock('@/lib/supabase/service-role-client', () => ({ createServiceRoleSupabaseClient: jest.fn() }))

const originalEnv = process.env
const rpc = jest.fn()
const request = new NextRequest('https://example.invalid/api/weather', {
  headers: { 'x-vercel-forwarded-for': '192.0.2.1', 'x-forwarded-for': '192.0.2.2' },
})

beforeEach(() => {
  process.env = { ...originalEnv, NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production' }
  jest.mocked(getServerUser).mockResolvedValue(null)
  rpc.mockReset()
  jest.mocked(createServiceRoleSupabaseClient).mockReturnValue({ rpc } as never)
})

afterEach(() => {
  process.env = originalEnv
  jest.restoreAllMocks()
})

function quota(allowed: boolean) {
  return {
    allowed, remaining: 200, burstRemaining: allowed ? 20 : 0,
    resetTime: Date.now() + 3600000, burstResetTime: Date.now() + 60000,
  }
}

it.each([
  { delay: 1_700, status: 200, bucket: 'tiles' as const },
  { delay: 3_000, status: 200, bucket: 'weather' as const },
  { delay: 4_500, status: 503, bucket: 'weather' as const },
  { delay: 3_000, status: 503, bucket: 'tiles' as const },
  { delay: 3_000, status: 503, bucket: 'account' as const },
])('waits for a bounded quota claim without double counting ($bucket, $delay ms)', async ({ delay, status, bucket }) => {
  const actual = jest.requireActual<typeof ServiceRoleModule>('@/lib/supabase/service-role-client')
  jest.mocked(createServiceRoleSupabaseClient).mockImplementationOnce(actual.createServiceRoleSupabaseClient)
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.invalid'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key'
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  jest.useFakeTimers()
  try {
    jest.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms)
      return controller.signal
    })
    const started = Promise.withResolvers<void>()
    const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => new Promise((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      setTimeout(() => resolve(Response.json(quota(true))), delay)
      started.resolve()
    }))
    const pending = withApiRoute(request, async () => NextResponse.json({ ok: true }), { rateLimitBucket: bucket })
    // Wait for the real Web Crypto digest before advancing the simulated network clock.
    await started.promise
    await jest.advanceTimersByTimeAsync(4_600)
    expect((await pending).status).toBe(status)
    expect(fetcher).toHaveBeenCalledTimes(1)
  } finally {
    jest.useRealTimers()
  }
})

it('uses a stable hashed key for each platform IP, environment and bucket across requests', async () => {
  rpc.mockResolvedValue({ data: quota(true), error: null })
  const first = await rateLimitRequest(request)
  expect(first).toMatchObject({ allowed: true, headers: { 'X-RateLimit-Remaining': '200' } })
  await rateLimitRequest(new NextRequest(request.url, { headers: { 'x-vercel-forwarded-for': '192.0.2.1' } }))
  await rateLimitRequest(request, 'tiles')
  process.env.VERCEL_ENV = 'preview'
  await rateLimitRequest(request)
  expect(rpc).toHaveBeenCalledWith('claim_api_rate_limit', expect.objectContaining({
    p_key_hash: expect.stringMatching(/^[a-f0-9]{64}$/), p_hourly: 400, p_burst: 90,
  }))
  const keys = rpc.mock.calls.map(([, args]) => args.p_key_hash)
  expect(keys[0]).toBe(keys[1])
  expect(new Set(keys).size).toBe(3)
  expect(JSON.stringify(rpc.mock.calls)).not.toContain('192.0.2.')
})

it('returns 429 and never calls the handler when the shared quota is exhausted', async () => {
  rpc.mockResolvedValue({ data: quota(false), error: null })
  const handler = jest.fn(async () => NextResponse.json({ ok: true }))
  const response = await withApiRoute(request, handler)
  expect(response.status).toBe(429)
  expect(Number(response.headers.get('Retry-After'))).toBeGreaterThan(0)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(handler).not.toHaveBeenCalled()
})

it.each(['missing credentials', 'timeout', 'rpc error', 'malformed response'])('fails closed on %s', async (scenario) => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  if (scenario === 'missing credentials') jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(null)
  if (scenario === 'timeout') rpc.mockRejectedValue(new Error('private detail'))
  if (scenario === 'rpc error') rpc.mockResolvedValue({ error: { message: 'private detail' }, data: quota(true) })
  if (scenario === 'malformed response') rpc.mockResolvedValue({ error: null, data: { allowed: true } })
  const handler = jest.fn(async () => NextResponse.json({ ok: true }))
  const response = await withApiRoute(request, handler)
  expect(response.status).toBe(503)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(await response.json()).toEqual({ error: 'Service temporarily unavailable' })
  expect(handler).not.toHaveBeenCalled()
})
