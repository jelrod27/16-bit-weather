/** @jest-environment node */

import { NextRequest, NextResponse } from 'next/server'
import { withApiRoute } from '@/lib/api/with-api-route'
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { getServerUser } from '@/lib/supabase/server'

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
