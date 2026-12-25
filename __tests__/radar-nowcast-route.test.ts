/** @jest-environment node */
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/radar/nowcast/route'

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true, headers: {} }),
}))
jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }))

it('shares the provider grid, respects slot boundaries and never dates a fallback as new', async () => {
  jest.useFakeTimers()
  jest.setSystemTime(Date.parse('2026-12-25T12:06:00Z'))
  const start = Date.parse('2026-12-25T12:15:00Z') / 1000
  const time = Array.from({ length: 8 }, (_, i) => start + i * 900)
  const dry = time.map(() => 0)
  const provider = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ minutely_15: { time, rain: dry, snowfall: dry, precipitation: dry } }))
    .mockImplementation(async () => new Response('', { status: 429 }))
  const request = (lat: string) => GET(new NextRequest('http://localhost/api/radar/nowcast?lat=' + lat + '&lon=-74.006'))
  try {
    const first = await request('40.7128')
    const original = await first.json()
    expect(first.status).toBe(200)
    expect((await request('40.71')).status).toBe(200)
    expect(provider).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(6 * 60_000)
    const fallback = await request('40.7128')
    expect(await fallback.json()).toEqual(original)
    expect(fallback.headers.get('Cache-Control')).toBe('no-store')
    expect(provider).toHaveBeenCalledTimes(2)
    jest.advanceTimersByTime(3 * 60_000)
    const unavailable = await request('40.7128')
    expect(unavailable.status).toBe(503)
    expect(unavailable.headers.get('Retry-After')).toBe('60')
    expect(unavailable.headers.get('Cache-Control')).toBe('no-store')
  } finally {
    provider.mockRestore()
    jest.useRealTimers()
  }
})
