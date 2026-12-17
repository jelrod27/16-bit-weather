/** @jest-environment node */

import { NextRequest, NextResponse } from 'next/server'
import { GET } from '@/app/api/weather/wis/route'
import { getWISScore, type WISScore } from '@/lib/services/nws-alerts-service'
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter'

jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }))
jest.mock('@/lib/services/nws-alerts-service', () => ({ getWISScore: jest.fn() }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn(async () => ({
    allowed: true, headers: { 'X-RateLimit-Remaining': '42' },
  })),
}))

const request = () => GET(new NextRequest('https://www.16bitweather.co/api/weather/wis'))
const score: WISScore = {
  score: 0, level: 'green', label: 'LOW', totalAlerts: 0,
  activeWarnings: 0, activeWatches: 0, activeAdvisories: 0,
  nwsWarnings: 0, nwsWatches: 0, nwsAdvisories: 0,
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(getWISScore).mockResolvedValue(score)
})

it('checks each caller but shares only overlapping national reads', async () => {
  const responses = await Promise.all([request(), request()])
  expect(rateLimitRequest).toHaveBeenCalledTimes(2)
  expect(getWISScore).toHaveBeenCalledTimes(1)
  for (const response of responses) {
    expect(await response.json()).toEqual(score)
    expect(response.headers.get('Vercel-CDN-Cache-Control')).toBe('public, s-maxage=60, stale-while-revalidate=30')
    expect(response.headers.get('Cache-Control')).toContain('max-age=0')
    expect(response.headers.has('X-RateLimit-Remaining')).toBe(false)
  }
  await request()
  expect(getWISScore).toHaveBeenCalledTimes(2)
})

it('clears a failed read and never caches the error', async () => {
  jest.mocked(getWISScore).mockRejectedValueOnce(new Error('NWS unavailable'))
  const response = await request()
  expect(response.status).toBe(500)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(response.headers.has('Vercel-CDN-Cache-Control')).toBe(false)
  expect((await request()).status).toBe(200)
})

it('returns the rate limiter response without starting a read', async () => {
  jest.mocked(rateLimitRequest).mockResolvedValueOnce({
    allowed: false, response: new NextResponse(null, { status: 429, headers: { 'Cache-Control': 'no-store' } }),
  })
  const response = await request()
  expect(response.status).toBe(429)
  expect(response.headers.has('Vercel-CDN-Cache-Control')).toBe(false)
  expect(getWISScore).not.toHaveBeenCalled()
})
