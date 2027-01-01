import {
  buildHrrrForecastFrames,
  buildIemHrrrTileTemplate,
  fetchHrrrRunMetadataSafe,
  isHrrrConusCoverage,
  isIemHrrrTilePath,
  normalizeHrrrRunMetadata,
} from '@/lib/radar/hrrr'
import { hrrrTileIntersectsCoverage } from '@/lib/radar/hrrr/coverage'
import { buildRadarMetadata } from '@/lib/radar/providers/registry'

describe('NOAA HRRR future radar via IEM', () => {
  it('keeps every overlapping world and edge tile at wide zooms', () => {
    expect(hrrrTileIntersectsCoverage(0, 0, 0)).toBe(true)
    const covered: string[] = []
    for (let x = 0; x < 8; x++) {
      for (let y = 0; y < 8; y++) {
        if (hrrrTileIntersectsCoverage(3, x, y)) covered.push(`${x}/${y}`)
      }
    }
    expect(covered).toEqual(['1/2', '1/3', '2/2', '2/3'])
  })

  it('checks IEM CONUS HRRR coverage while excluding Calgary, Hawaii, Alaska, and overseas', () => {
    expect(isHrrrConusCoverage(37.7749, -122.4194)).toBe(true) // San Francisco
    expect(isHrrrConusCoverage(40.7128, -74.006)).toBe(true) // New York
    expect(isHrrrConusCoverage(43.6532, -79.3832)).toBe(true) // Toronto
    expect(isHrrrConusCoverage(51.0447, -114.0719)).toBe(false) // Calgary (north of ~50N IEM raster)
    expect(isHrrrConusCoverage(21.3069, -157.8583)).toBe(false) // Honolulu
    expect(isHrrrConusCoverage(61.2181, -149.9003)).toBe(false) // Anchorage
    expect(isHrrrConusCoverage(51.5072, -0.1276)).toBe(false) // London
  })

  it('normalizes IEM HRRR run metadata into an immutable init timestamp', () => {
    expect(normalizeHrrrRunMetadata({
      model_init_utc: '2026-12-08T20:00:00Z',
      forecast_minute: 0,
    })).toEqual({
      modelInitUtc: '2026-12-08T20:00:00.000Z',
      initStamp: '202612082000',
    })

    expect(normalizeHrrrRunMetadata({ radar: { past: [] } })).toBeNull()
    expect(normalizeHrrrRunMetadata(null)).toBeNull()
  })

  it('aligns future HRRR frames strictly ahead of the latest observed scan', () => {
    const run = {
      modelInitUtc: '2026-12-08T20:00:00.000Z',
      initStamp: '202612082000',
    }
    const latestObservedMs = Date.parse('2026-12-08T22:20:00Z')
    const frames = buildHrrrForecastFrames(run, latestObservedMs, 12)

    expect(frames).toHaveLength(12)
    expect(frames[0]).toMatchObject({
      isoTime: '2026-12-08T22:30:00.000Z',
      offsetMinutes: 10,
      isLive: false,
      isForecast: true,
      tilePath: '/iem/hrrr::REFP-F0150-202612082000',
    })
    expect(frames[1]).toMatchObject({
      isoTime: '2026-12-08T22:45:00.000Z',
      offsetMinutes: 25,
      tilePath: '/iem/hrrr::REFP-F0165-202612082000',
    })
    expect(frames.at(-1)).toMatchObject({
      isoTime: '2026-12-09T01:15:00.000Z',
      offsetMinutes: 175,
      tilePath: '/iem/hrrr::REFP-F0315-202612082000',
    })
  })

  it('shares metadata loads and expires the original run after failed refreshes', async () => {
    const originalFetch = globalThis.fetch
    const start = Date.parse('2026-12-08T22:20:00Z')
    const run = { model_init_utc: '2026-12-08T20:00:00Z' }
    jest.useFakeTimers().setSystemTime(start)
    globalThis.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => run })
      .mockRejectedValue(new TypeError('fetch failed'))
    try {
      const expected = normalizeHrrrRunMetadata(run)
      expect(await Promise.all([fetchHrrrRunMetadataSafe(), fetchHrrrRunMetadataSafe()])).toEqual([expected, expected])
      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
      jest.setSystemTime(start + 6 * 60_000)
      expect(await fetchHrrrRunMetadataSafe()).toEqual(expected)
      jest.setSystemTime(start + 15 * 60_000 + 1)
      expect(await fetchHrrrRunMetadataSafe()).toBeNull()
      expect(globalThis.fetch).toHaveBeenCalledTimes(4)
    } finally {
      globalThis.fetch = originalFetch
      jest.useRealTimers()
    }
  })

  it('uses the direct IEM endpoint for both attempts when cold metadata stalls', async () => {
    const run = { model_init_utc: '2026-12-08T20:00:00Z' }
    const fetcher = jest.fn().mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(options.signal.reason))
    })).mockResolvedValueOnce({ ok: true, json: async () => run })
    jest.useFakeTimers()
    try {
      const pending = fetchHrrrRunMetadataSafe(fetcher)
      await jest.advanceTimersByTimeAsync(5000)
      expect(await pending).toEqual(normalizeHrrrRunMetadata(run))
      expect(fetcher).toHaveBeenCalledTimes(2)
      for (const [url] of fetcher.mock.calls) {
        expect(url).toBe('https://iem.weather.im/data/gis/images/4326/hrrr/refp_0000.json')
      }
    } finally {
      jest.useRealTimers()
    }
  })

  it('recovers a dropped cold metadata connection without retrying an HTTP rejection', async () => {
    const run = { model_init_utc: '2026-12-08T20:00:00Z' }
    const fetcher = jest.fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({ ok: true, json: async () => run })
      .mockResolvedValueOnce({ ok: false, status: 429 })
    expect(await fetchHrrrRunMetadataSafe(fetcher)).toEqual(normalizeHrrrRunMetadata(run))
    expect(await fetchHrrrRunMetadataSafe(fetcher)).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('switches HRRR tile product between precip-type (REFP) and reflectivity (REFD)', () => {
    const path = '/iem/hrrr::REFP-F0150-202612082000'
    expect(isIemHrrrTilePath(path)).toBe(true)
    expect(isIemHrrrTilePath('/v2/radar/abc123')).toBe(false)
    expect(buildIemHrrrTileTemplate(path, { snow: true })).toBe(
      '/api/radar/tile/iem/hrrr::REFP-F0150-202612082000/{z}/{x}/{y}.png',
    )
    expect(buildIemHrrrTileTemplate(path, { snow: false })).toBe(
      '/api/radar/tile/iem/hrrr::REFD-F0150-202612082000/{z}/{x}/{y}.png',
    )
  })

  it('appends HRRR forecast frames in buildRadarMetadata for CONUS and skips outside CONUS', async () => {
    const rainviewerManifest = {
      version: '2.0',
      generated: Math.floor(Date.parse('2026-12-08T22:20:00Z') / 1000),
      host: 'https://tilecache.rainviewer.com',
      radar: {
        past: [
          { time: Math.floor(Date.parse('2026-12-08T22:10:00Z') / 1000), path: '/v2/radar/aaa111' },
          { time: Math.floor(Date.parse('2026-12-08T22:20:00Z') / 1000), path: '/v2/radar/bbb222' },
        ],
      },
    }
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const parsedUrl = new URL(String(input))
      if (parsedUrl.hostname === 'iem.weather.im') {
        return {
          ok: true,
          json: async () => ({ model_init_utc: '2026-12-08T20:00:00Z' }),
        }
      }
      return {
        ok: true,
        json: async () => rainviewerManifest,
      }
    }) as unknown as typeof fetch

    const usMetadata = await buildRadarMetadata(37.7749, -122.4194, fetchMock)
    expect(usMetadata.frames).toHaveLength(14)
    expect(usMetadata.frames[1].isLive).toBe(true)
    expect(usMetadata.frames[2].isForecast).toBe(true)
    expect(usMetadata.forecastProvider).toEqual({
      id: 'iem-hrrr',
      displayName: 'NOAA HRRR Future Radar',
      attribution: 'NOAA HRRR via IEM',
      modelInitUtc: '2026-12-08T20:00:00.000Z',
    })

    const londonMetadata = await buildRadarMetadata(51.5072, -0.1276, fetchMock)
    expect(londonMetadata.frames).toHaveLength(2)
    expect(londonMetadata.forecastProvider).toBeUndefined()
  })
})
