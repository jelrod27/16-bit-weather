jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({ status: init?.status ?? 200, headers: new Headers(init?.headers), json: async () => body }) } }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({ rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true, headers: { 'X-RateLimit-Remaining': '99' } }) }))
jest.mock('@/lib/fetch-with-timeout', () => ({ fetchWithTimeout: jest.fn() }))
jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }))

import { GET } from '@/app/api/read-your-sky/route'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter'

const fetchMock = jest.mocked(fetchWithTimeout)
const request = (params: Record<string, string>): Parameters<typeof GET>[0] => ({ nextUrl: { searchParams: new URLSearchParams(params) } }) as Parameters<typeof GET>[0]

beforeEach(() => { jest.clearAllMocks() })

describe('Read your sky API boundary', () => {
  test.each([{ lat: '91', lon: '0' }, { lat: '0junk', lon: '0' }, { lat: '', lon: '0' }, { lat: '0', lon: 'Infinity' }])('rejects malformed coordinates before calling the provider: %j', async params => {
    expect((await GET(request(params))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('rejects duplicate lat or lon parameters before calling the provider', async () => {
    const dupReq = { nextUrl: { searchParams: new URLSearchParams('lat=51.5&lat=52&lon=0') } } as Parameters<typeof GET>[0]
    expect((await GET(dupReq)).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('accepts valid near-zero exponent-notation coordinates', async () => {
    const now = Math.floor(Date.now() / 1000)
    fetchMock.mockResolvedValueOnce({ ok: true, headers: new Headers(), json: async () => ({
      timezone: 'UTC', current_units: { time: 'unixtime', cloud_cover: '%' }, current: { time: now, cloud_cover: 40 },
    }) } as Response)
    const response = await GET(request({ lat: '51.5', lon: '1e-7' }))
    expect(response.status).toBe(200)
  })

  test('uses one bounded Best Match request and returns validated current/partial information', async () => {
    const now = Math.floor(Date.now() / 1000)
    fetchMock.mockResolvedValue({ ok: true, headers: new Headers(), json: async () => ({
      timezone: 'UTC', current_units: { time: 'unixtime', cloud_cover: '%' }, current: { time: now, cloud_cover: 70 },
    }) } as Response)
    const response = await GET(request({ lat: '0', lon: '0' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.current.total).toBe(70)
    expect(data.current.layers).toEqual([null, null, null])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(String(fetchMock.mock.calls[0][0]))
    expect(url.searchParams.get('forecast_hours')).toBe('3')
    expect(url.searchParams.get('timeformat')).toBe('unixtime')
    expect(url.searchParams.get('models')).toBeNull()
    expect(url.searchParams.get('daily')).toBeNull()
    const variables = [url.searchParams.get('current'), url.searchParams.get('hourly')].join(',').split(',')
    expect(variables.length).toBeLessThanOrEqual(10)
  })

  test.each([
    { lat: '40.7128', lon: '-74.0060', timezone: 'America/New_York', low: 1 },
    { lat: '38', lon: '-89', timezone: 'America/Chicago', low: 2 },
    { lat: '37', lon: '-91', timezone: 'America/Chicago', low: 5 },
  ])('returns a fresh partial estimate when the total is zero but low cover is $low%', async ({ lat, lon, timezone, low }) => {
    const now = Math.floor(Date.now() / 1000)
    fetchMock.mockResolvedValueOnce({ ok: true, headers: new Headers(), json: async () => ({
      timezone,
      current_units: { time: 'unixtime', cloud_cover: '%', cloud_cover_low: '%', cloud_cover_mid: '%', cloud_cover_high: '%' },
      current: { time: now, cloud_cover: 0, cloud_cover_low: low, cloud_cover_mid: 0, cloud_cover_high: 0 },
      hourly_units: { time: 'unixtime', cloud_cover: '%' },
      hourly: { time: [now + 3600], cloud_cover: [5] },
    }) } as Response)
    const response = await GET(request({ lat, lon }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.current.total).toBeNull()
    expect(data.current.layers).toEqual([low, 0, 0])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(data.hours).toEqual([{ time: (now + 3600) * 1000, total: 5 }])
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  test('uses the established rate limit and stops before upstream work when denied', async () => {
    jest.mocked(rateLimitRequest).mockResolvedValueOnce({ allowed: false, response: { status: 429 } } as Awaited<ReturnType<typeof rateLimitRequest>>)
    expect((await GET(request({ lat: '0', lon: '0' }))).status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('returns an unavailable response for stale data or provider failure', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, headers: new Headers(), json: async () => ({
      timezone: 'UTC', current_units: { time: 'unixtime', cloud_cover: '%' }, current: { time: Math.floor(Date.now() / 1000) - 7200, cloud_cover: 0 },
    }) } as Response)
    expect((await GET(request({ lat: '2', lon: '1' }))).status).toBe(502)
    fetchMock.mockRejectedValueOnce(new Error('provider unavailable'))
    const failed = await GET(request({ lat: '2', lon: '1' }))
    expect(failed.status).toBe(502)
    expect(await failed.json()).toEqual({ error: 'Current sky estimate unavailable' })
  })
})

test('shares a sky load without extending a nearly expired model timestamp', async () => {
  jest.useFakeTimers()
  try {
    const current = Math.floor(Date.now() / 1000) - 29 * 60
    fetchMock.mockResolvedValue({ ok: true, headers: new Headers(), json: async () => ({
      timezone: 'UTC', current_units: { time: 'unixtime', cloud_cover: '%' }, current: { time: current, cloud_cover: 15 },
    }) } as Response)
    const load = () => GET(request({ lat: '42', lon: '12' }))
    const [a, b] = await Promise.all([load(), load()])
    expect(a.status).toBe(200)
    expect(await a.json()).toEqual(await b.json())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(61_000)
    expect((await load()).status).toBe(502)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  } finally {
    jest.useRealTimers()
  }
})
