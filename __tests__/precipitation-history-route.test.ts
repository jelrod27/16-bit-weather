jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, init?: ResponseInit) => ({
  status: init?.status ?? 200, json: async () => body,
}) } }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({ rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true, headers: {} }) }))
jest.mock('@/lib/fetch-with-timeout', () => ({ fetchWithTimeout: jest.fn() }))

import { GET } from '@/app/api/weather/precipitation-history/route'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'

const provider = jest.mocked(fetchWithTimeout)
const load = (lat: string) => GET({ nextUrl: { searchParams: new URLSearchParams({ lat, lon: '1' }) } } as Parameters<typeof GET>[0])
const fixture = () => ({
  utc_offset_seconds: 0,
  current: { precipitation: 0, temperature_2m: 45 },
  hourly: {
    time: Array.from({ length: 24 }, (_, i) => new Date(Date.now() - i * 3600000).toISOString().slice(0, 16)),
    temperature_2m: Array(24).fill(45), precipitation: Array(24).fill(1),
  },
  daily: { time: ['yesterday', 'today'], temperature_2m_max: [51, 53], precipitation_sum: [10, 14] },
})

test('requests just the six needed measurements once for concurrent rolling totals', async () => {
  provider.mockResolvedValue({ ok: true, json: async () => fixture() } as Response)
  const [a, b] = await Promise.all([load('10'), load('10')])
  expect(await a.json()).toMatchObject({ dataQuality: 'full', rain24h: 0.94, snow24h: 0 })
  expect(await b.json()).toEqual(await a.json())
  expect(provider).toHaveBeenCalledTimes(1)
  const [url, options] = provider.mock.calls[0]
  const params = new URL(String(url)).searchParams
  expect(['current', 'hourly', 'daily'].flatMap(key => params.get(key)?.split(','))).toHaveLength(6)
  expect(options?.maxRetries).toBe(0)
})

test('refuses missing totals and quota responses without caching them as dry weather', async () => {
  jest.useFakeTimers()
  provider.mockClear().mockResolvedValueOnce({ ok: false, status: 429 } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...fixture(), daily: {} }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => fixture() } as Response)
  try {
    expect((await load('11')).status).toBe(502)
    expect((await load('11')).status).toBe(502)
    expect(provider).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(60_001)
    expect((await load('11')).status).toBe(502)
    expect((await load('11')).status).toBe(200)
    expect((await load('200')).status).toBe(400)
    expect(provider).toHaveBeenCalledTimes(3)
  } finally { jest.useRealTimers() }
})
