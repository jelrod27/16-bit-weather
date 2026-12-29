/** @jest-environment node */

jest.mock('@sentry/nextjs', () => ({ logger: { warn: jest.fn() } }))

const sampleManifest = {
  version: '2.0',
  generated: 1718841600,
  host: 'https://tilecache.rainviewer.com',
  radar: {
    past: [
      { time: 1718840400, path: '/v2/radar/1718840400' },
      { time: 1718841000, path: '/v2/radar/1718841000' },
      { time: 1718841600, path: '/v2/radar/1718841600' },
    ],
  },
}

jest.mock('@/lib/radar/rainviewer/fetch-manifest', () => ({
  fetchRainViewerManifest: jest.fn(async () => ({
    version: sampleManifest.version,
    generated: sampleManifest.generated,
    host: sampleManifest.host,
    past: sampleManifest.radar.past,
  })),
}))

import { logger } from '@sentry/nextjs'
import { GET } from '@/app/api/radar/metadata/route'
import { NextRequest } from 'next/server'

describe('GET /api/radar/metadata', () => {
  beforeEach(() => { jest.clearAllMocks() })
  afterEach(() => { jest.restoreAllMocks() })

  it('returns 400 when coordinates are missing', async () => {
    const res = await GET(new NextRequest('http://localhost/api/radar/metadata'))

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ error: 'Missing required parameters: lat, lon' })
  })

  it('returns 400 when coordinates are invalid', async () => {
    const res = await GET(new NextRequest('http://localhost/api/radar/metadata?lat=91&lon=-75'))

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toEqual({ error: 'Coordinates out of valid range' })
  })

  it('logs the reason when HRRR falls back to observations without exposing coordinates', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 429 }))
    const res = await GET(new NextRequest('http://localhost/api/radar/metadata?lat=40.7128&lon=-74.006'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.selectedProvider.id).toBe('rainviewer')
    expect(body.frames.length).toBe(3)
    expect(body.coverageRegion).toBe('us')
    expect(body.rainviewer.host).toContain('tilecache.rainviewer.com')
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn).toHaveBeenCalledWith('Radar forecast fallback', {
      provider: 'iem-hrrr', mode: 'observed-only', reason: 'http-429',
      frameCount: 3, refreshIntervalSeconds: 30,
    })
    expect(body.refreshIntervalSeconds).toBe(30)
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=20')
  })

  it('recognizes a nested connection timeout without logging the upstream error text', async () => {
    const error = new TypeError('fetch failed', { cause: { name: 'ConnectTimeoutError', message: 'private' } })
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(error)
    const res = await GET(new NextRequest('http://localhost/api/radar/metadata?lat=40&lon=-74'))
    expect(res.status).toBe(200)
    expect(logger.warn).toHaveBeenCalledWith('Radar forecast fallback', expect.objectContaining({
      mode: 'observed-only', reason: 'timeout',
    }))
    expect(JSON.stringify(jest.mocked(logger.warn).mock.calls)).not.toContain('private')
  })

  it('records a timeout only after both metadata requests stall', async () => {
    jest.useFakeTimers()
    try {
      const fetchRun = jest.spyOn(globalThis, 'fetch').mockImplementation((_url, options) =>
        new Promise((_resolve, reject) => {
          const signal = options!.signal!
          signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        }),
      )
      const pending = GET(new NextRequest('http://localhost/api/radar/metadata?lat=40&lon=-74'))
      await jest.advanceTimersByTimeAsync(5000)
      expect((await pending).status).toBe(200)
      expect(fetchRun).toHaveBeenCalledTimes(2)
      expect(logger.warn).toHaveBeenCalledTimes(1)
      expect(logger.warn).toHaveBeenCalledWith('Radar forecast fallback', expect.objectContaining({
        mode: 'observed-only', reason: 'timeout',
      }))
    } finally {
      jest.useRealTimers()
    }
  })

  it('distinguishes a cached forecast from an observation-only response', async () => {
    jest.useFakeTimers().setSystemTime(sampleManifest.generated * 1000)
    try {
      const request = () => GET(new NextRequest('http://localhost/api/radar/metadata?lat=40&lon=-74'))
      jest.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(Response.json({ model_init_utc: new Date(sampleManifest.generated * 1000).toISOString() }))
        .mockRejectedValue(new TypeError('fetch failed'))
      expect((await (await request()).json()).forecastProvider.id).toBe('iem-hrrr')
      expect(logger.warn).not.toHaveBeenCalled()
      jest.advanceTimersByTime(6 * 60_000)
      expect((await (await request()).json()).forecastProvider.id).toBe('iem-hrrr')
      expect(logger.warn).toHaveBeenCalledWith('Radar forecast fallback', expect.objectContaining({
        mode: 'cached-run', reason: 'network',
      }))
    } finally {
      jest.useRealTimers()
    }
  })

  it('returns RainViewer metadata for international locations', async () => {
    const res = await GET(new NextRequest('http://localhost/api/radar/metadata?lat=51.5072&lon=-0.1276'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.selectedProvider.id).toBe('rainviewer')
    expect(body.coverageRegion).toBe('global')
    expect(logger.warn).not.toHaveBeenCalled()
    expect(body.refreshIntervalSeconds).toBe(300)
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=120')
  })
})
