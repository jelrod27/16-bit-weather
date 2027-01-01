/** @jest-environment node */

import { NextRequest, NextResponse } from 'next/server'
import buildCspHeader from '@/lib/security/csp.cjs'
import type * as SentryModule from '@sentry/nextjs'
import type { GET } from '@/app/api/radar/tile/[...path]/route'
import type * as RateLimiterModule from '@/lib/services/weather-rate-limiter'

jest.mock('@sentry/nextjs', () => ({ captureException: jest.fn(), addBreadcrumb: jest.fn() }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn(async () => ({
    allowed: true,
    headers: { 'X-RateLimit-Remaining': '1199' },
  })),
}))

const PATH = 'v2/radar/abc123/256/4/3/6/2/1_1.png'
const HRRR = 'iem/hrrr::REFP-F0150-202612082000/5/5/12.png'
const MAP_REQUEST = {
  Accept: 'image/webp,*/*',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'image',
}
const START = new Date('2026-11-08T12:00:00Z')
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

describe('radar tile proxy', () => {
  let get: typeof GET
  let sentry: typeof SentryModule
  let limiter: typeof RateLimiterModule
  let fetchMock: jest.MockedFunction<typeof fetch>
  const originalFetch = global.fetch

  function request(path = PATH, headers: Record<string, string> = {}): ReturnType<typeof get> {
    return get(new NextRequest(`http://localhost/api/radar/tile/${path}`, { headers }), {
      params: Promise.resolve({ path: path.split('/') }),
    })
  }

  beforeEach(async () => {
    jest.resetModules()
    jest.useFakeTimers()
    jest.setSystemTime(START)
    sentry = await import('@sentry/nextjs')
    limiter = await import('@/lib/services/weather-rate-limiter')
    get = (await import('@/app/api/radar/tile/[...path]/route')).GET
    fetchMock = jest.fn()
    global.fetch = fetchMock
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('keeps a missing image failed without reporting an application defect or caching a fake tile', async () => {
    fetchMock.mockResolvedValue(new Response('Not Found', { status: 404 }))

    const response = await request()

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('1199')
    expect(await response.json()).toEqual({ error: 'Radar tile unavailable' })
    expect(sentry.captureException).not.toHaveBeenCalled()
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({
      category: 'radar.tile', level: 'warning',
      data: { tile: PATH, upstreamStatus: 404, staleFallback: false },
    }))

    expect((await request()).status).toBe(404)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([400, 410, 429, 500])('reports unexpected upstream HTTP %i with its status and a failed response', async (status) => {
    fetchMock.mockResolvedValue(new Response('upstream details', { status }))

    const response = await request()

    expect(response.status).toBe(502)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ error: 'Failed to fetch radar tile' })
    expect(sentry.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ status }),
      expect.objectContaining({ tags: { context: 'radar-tile' }, extra: expect.objectContaining({ tile: PATH, upstreamStatus: status, staleFallback: false }) }),
    )
  })

  it.each([PATH, HRRR])('records a direct timeout as a breadcrumb for %s', async path => {
    const stale = path === HRRR
    if (stale) {
      fetchMock.mockResolvedValueOnce(new Response(PNG))
      await request(path)
      jest.advanceTimersByTime(10 * 60_000 + 1)
    }
    // Native timeout signals do not run on Jest's fake clock.
    jest.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms)
      return controller.signal
    })
    fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      const signal = options!.signal!
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    const pending = request(path, MAP_REQUEST)
    await jest.advanceTimersByTimeAsync(stale ? 1500 : 8000)
    const response = await pending
    expect(response.status).toBe(stale ? 200 : 502)
    if (stale) {
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
      expect(response.headers.get('cache-control')).toContain('max-age=60,')
    }
    expect(fetchMock).toHaveBeenCalledTimes(stale ? 2 : 1)
    expect(sentry.captureException).not.toHaveBeenCalled()
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({
      category: 'upstream-timeout', data: expect.objectContaining({ tile: path, staleFallback: stale }),
    }))
  })

  it('keeps the refresh running if the forecast fallback expires before the stall check', async () => {
    fetchMock.mockResolvedValueOnce(new Response(PNG))
    await request(HRRR)
    jest.advanceTimersByTime(60 * 60_000 - 1000)

    const fresh = new Uint8Array([...PNG, 1])
    fetchMock.mockImplementationOnce((_url, options) => new Promise((resolve, reject) => {
      const signal = options!.signal!
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      setTimeout(() => resolve(new Response(fresh)), 2000)
    }))
    const pending = request(HRRR)
    await jest.advanceTimersByTimeAsync(2000)
    const response = await pending
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(fresh)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives a stalled refresh eight seconds without serving expired forecast imagery', async () => {
    fetchMock.mockResolvedValueOnce(new Response(PNG))
    await request(HRRR)
    jest.advanceTimersByTime(60 * 60_000 - 1000)

    fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      const signal = options!.signal!
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    const pending = request(HRRR)
    await jest.advanceTimersByTimeAsync(7999)
    const signal = fetchMock.mock.calls[1][1]?.signal
    expect(signal?.aborted).toBe(false)
    await jest.advanceTimersByTimeAsync(1)
    expect(signal?.aborted).toBe(true)
    const response = await pending
    expect(response.status).toBe(502)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps transport failures observable', async () => {
    const failure = new Error('connection failed')
    fetchMock.mockRejectedValue(failure)

    expect((await request()).status).toBe(502)
    expect(sentry.captureException).toHaveBeenCalledWith(failure, expect.objectContaining({ tags: { context: 'radar-tile' } }))
  })

  it('coalesces concurrent cold requests and caches the original PNG for ten minutes', async () => {
    let finish!: (response: Response) => void
    const upstream = new Promise<Response>((resolve) => { finish = resolve })
    fetchMock.mockReturnValue(upstream)
    const requests = [request(), request(), request()]
    await Promise.resolve()
    await Promise.resolve()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(`https://tilecache.rainviewer.com/${PATH}`, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    finish(new Response(PNG, { headers: { 'Content-Type': 'image/png' } }))

    for (const response of await Promise.all(requests)) {
      expect(response.status).toBe(200)
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    }
    jest.setSystemTime(START.getTime() + 10 * 60_000)
    expect((await request()).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shares a failed refresh, serves real cached bytes, and never extends the one-hour stale ceiling', async () => {
    fetchMock.mockResolvedValueOnce(new Response(PNG, { headers: { 'Content-Type': 'image/png' } }))
    await request()
    jest.setSystemTime(START.getTime() + 10 * 60_000 + 1)
    fetchMock.mockResolvedValue(new Response('Not Found', { status: 404 }))

    const responses = await Promise.all([request(), request()])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const response of responses) {
      expect(response.status).toBe(200)
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
      expect(response.headers.get('cache-control')).toBe('public, max-age=60, stale-while-revalidate=300')
    }
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({
      data: { tile: PATH, upstreamStatus: 404, staleFallback: true },
    }))
    expect(sentry.captureException).not.toHaveBeenCalled()

    jest.setSystemTime(START.getTime() + 60 * 60_000)
    expect((await request()).status).toBe(200)
    jest.setSystemTime(START.getTime() + 60 * 60_000 + 1)
    expect((await request()).status).toBe(404)
    expect(fetchMock).toHaveBeenCalledTimes(4)

    fetchMock.mockResolvedValueOnce(new Response(PNG))
    expect((await request()).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('reports unexpected upstream failures even when stale imagery can be served', async () => {
    fetchMock.mockResolvedValueOnce(new Response(PNG))
    await request()
    jest.setSystemTime(START.getTime() + 10 * 60_000 + 1)
    fetchMock.mockResolvedValueOnce(new Response('unavailable', { status: 500 }))

    const response = await request()

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect(sentry.captureException).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }), expect.objectContaining({
      extra: expect.objectContaining({ upstreamStatus: 500, staleFallback: true }),
    }))
  })

  it('rejects paths outside the allowlist without contacting the upstream', async () => {
    const response = await request('https://example.com/private')
    expect(response.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()

    const badIem = await request('iem/ridge::USCOMP-N0Q-0/5/5/12.png')
    expect(badIem.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['3/8/1', '2/1/4', '13/0/0'])('rejects invalid HRRR coordinates %s', async coords => {
    expect((await request(HRRR.replace('5/5/12', coords))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['REFP', 'REFD'])('returns transparent imagery outside %s coverage without fetching or retrying', async product => {
    const response = await request(`iem/hrrr::${product}-F0135-202612310200/3/0/0.png`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('1199')
    const image = Buffer.from(await response.arrayBuffer())
    expect(image.subarray(0, PNG.length)).toEqual(Buffer.from(PNG))
    expect(image.readUInt32BE(16)).toBe(1)
    expect(image.readUInt32BE(20)).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('proxies allowlisted IEM HRRR future reflectivity tiles through the same cache', async () => {
    const iemPath = 'iem/hrrr::REFP-F0150-202612082000/5/5/12.png'
    fetchMock.mockResolvedValueOnce(new Response(PNG, { headers: { 'Content-Type': 'image/png' } }))

    const response = await request(iemPath)
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://iem.weather.im/cache/tile.py/1.0.0/hrrr::REFP-F0150-202612082000/5/5/12.png',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('shares one recovery request for a dropped HRRR connection and caches the real tile', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(new Response(PNG))
    const responses = await Promise.all([request(HRRR), request(HRRR)])
    for (const response of [...responses, await request(HRRR)]) {
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    }
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentry.captureException).not.toHaveBeenCalled()
  })

  it('shares recovery for a stalled cold future tile', async () => {
    fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(options!.signal!.reason))
    })).mockResolvedValueOnce(new Response(PNG))
    const pending = Promise.all([request(HRRR), request(HRRR)])
    await jest.advanceTimersByTimeAsync(8000)
    for (const response of await pending) {
      expect(response.status).toBe(200)
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    }
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect((await request(HRRR)).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([5, 6, 7, 8, 9, 12])('shares early recovery for a stalled HRRR tile at zoom %i', async zoom => {
    const scale = 2 ** (zoom - 5)
    const path = `iem/hrrr::REFP-F0240-202612082000/${zoom}/${5 * scale}/${12 * scale}.png`
    fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(options!.signal!.reason))
    })).mockResolvedValueOnce(new Response(PNG))
    const pending = Promise.all([request(path), request(path)])
    await jest.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(500)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true)
    for (const response of [...await pending, await request(path)]) {
      expect(response.status).toBe(200)
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    }
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps a slow but successful HRRR request alive for the full budget', async () => {
    fetchMock.mockImplementation((_url, options) => new Promise((resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(options!.signal!.reason))
      setTimeout(() => resolve(new Response(PNG)), 5000)
    }))
    const pending = request(HRRR)
    await jest.advanceTimersByTimeAsync(8000)
    const response = await pending
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('accepts a late original tile even if the recovery request fails', async () => {
    fetchMock.mockImplementationOnce((_url, options) => new Promise((resolve, reject) => {
      const signal = options!.signal!
      const timer = setTimeout(() => resolve(new Response(PNG)), 7300)
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(signal.reason)
      }, { once: true })
    })).mockResolvedValueOnce(new Response(null, { status: 503 }))
    const pending = request(HRRR)
    await jest.advanceTimersByTimeAsync(6000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(false)
    await jest.advanceTimersByTimeAsync(1400)
    expect(new Uint8Array(await (await pending).arrayBuffer())).toEqual(PNG)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentry.captureException).not.toHaveBeenCalled()
  })

  it('caches a recovery tile arriving after the original eight-second cutoff', async () => {
    fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(options!.signal!.reason))
    })).mockImplementationOnce(() => new Promise(resolve => {
      setTimeout(() => resolve(new Response(PNG)), 7000)
    }))
    const pending = request(HRRR)
    await jest.advanceTimersByTimeAsync(8500)
    for (const response of [await pending, await request(HRRR)]) {
      expect(response.status).toBe(200)
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
    }
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })

  it.each([false, true])('stops stalled HRRR loads after 9.5 seconds (early failure: %s)', async earlyFailure => {
    if (earlyFailure) {
      fetchMock.mockImplementationOnce(() => new Promise((_resolve, reject) => {
        setTimeout(() => reject(new TypeError('fetch failed')), 1200)
      }))
    }
    fetchMock.mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(options!.signal!.reason))
    }))
    const pending = request(HRRR)
    await jest.advanceTimersByTimeAsync(9499)
    expect(fetchMock.mock.calls[1][1]?.signal?.aborted).toBe(false)
    await jest.advanceTimersByTimeAsync(1)
    const response = await pending
    expect(response.status).toBe(502)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({
      category: 'upstream-timeout', data: expect.objectContaining({ tile: HRRR, staleFallback: false }),
    }))
  })

  it('recovers a globe tile directly after both IEM requests stall without redirecting API clients', async () => {
    fetchMock.mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      const signal = options!.signal!
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    const tile = 'iem/hrrr::REFP-F0120-202612310300/3/1/2.png'
    const globe = request(tile, { ...MAP_REQUEST, 'Sec-Fetch-Dest': 'empty' })
    const api = request(tile)
    await jest.advanceTimersByTimeAsync(9500)
    const response = await globe
    expect(response.status).toBe(307)
    const destination = 'https://iem.weather.im/cache/tile.py/1.0.0/hrrr::REFP-F0120-202612310300/3/1/2.png'
    expect(response.headers.get('location')).toBe(destination)
    for (const [url] of fetchMock.mock.calls) expect(url).toBe(destination)
    const connections = buildCspHeader(true).split('; ').find(rule => rule.startsWith('connect-src '))
    expect(connections?.split(' ')).toContain('https://iem.weather.im/cache/tile.py/1.0.0/')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('1199')
    expect((await api).status).toBe(502)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('preserves the classic map product and retries through the proxy on the next load', async () => {
    const tile = HRRR.replace('REFP', 'REFD')
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')).mockRejectedValueOnce(new TypeError('fetch failed'))
    const response = await request(tile, MAP_REQUEST)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(
      'https://iem.weather.im/cache/tile.py/1.0.0/hrrr::REFD-F0150-202612082000/5/5/12.png',
    )
    fetchMock.mockResolvedValueOnce(new Response(PNG))
    expect((await request(tile, MAP_REQUEST)).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['Sec-Fetch-Site', 'cross-site'],
    ['Sec-Fetch-Mode', 'navigate'],
    ['Sec-Fetch-Dest', 'document'],
    ['Accept', 'application/json'],
    ['Authorization', 'test'],
    ['Sentry-Trace', 'test'],
    ['Baggage', 'test'],
    ['Traceparent', 'test'],
    ['Tracestate', 'test'],
    ['X-Vercel-Protection-Bypass', 'test'],
    ['X-Vercel-Trusted-OIDC-IdP-Token', 'test'],
  ])('does not forward a request with %s outside the map request policy', async (header, value) => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const response = await request(HRRR, { ...MAP_REQUEST, [header]: value })
    expect(response.status).toBe(502)
    expect(response.headers.has('location')).toBe(false)
  })

  it.each([404, 429, 503])('does not retry or redirect an HTTP %i from IEM', async status => {
    fetchMock.mockResolvedValue(new Response(null, { status }))
    expect((await request(HRRR, MAP_REQUEST)).status).toBe(status === 404 ? 404 : 502)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('uses the tile quota and preserves a rate-limit rejection before fetching', async () => {
    const blocked = NextResponse.json({ error: 'Too Many Requests' }, { status: 429, headers: { 'Retry-After': '60' } })
    jest.mocked(limiter.rateLimitRequest).mockResolvedValueOnce({ allowed: false, response: blocked })

    const response = await request()

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('60')
    expect(limiter.rateLimitRequest).toHaveBeenCalledWith(expect.anything(), 'tiles')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
