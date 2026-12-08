import {
  buildFramesFromRainViewerPast,
  formatRainViewerHistoryLabel,
  normalizeRainViewerManifest,
} from '@/lib/radar/rainviewer'
import {
  clearRainViewerManifestCache,
  fetchRainViewerManifest,
} from '@/lib/radar/rainviewer/fetch-manifest'

describe('RainViewer manifest helpers', () => {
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

  it('normalizes manifest payload', () => {
    const manifest = normalizeRainViewerManifest(sampleManifest)
    expect(manifest.host).toBe('https://tilecache.rainviewer.com')
    expect(manifest.past).toHaveLength(3)
  })

  it('marks the newest frame as the latest available frame', () => {
    const manifest = normalizeRainViewerManifest(sampleManifest)
    const frames = buildFramesFromRainViewerPast(manifest.past)

    expect(frames).toHaveLength(3)
    expect(frames[2].isLive).toBe(true)
    expect(frames[0].tilePath).toBe('/v2/radar/1718840400')
    expect(frames[0].offsetMinutes).toBe(-20)
  })

  it('formats a 2-hour label for a full RainViewer loop', () => {
    expect(formatRainViewerHistoryLabel(13)).toBe('-2h')
  })

  it('fetches manifest with cache: no-store and hard-expires after 2 minutes instead of serving stale data', async () => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-08T22:00:00Z'))
    clearRainViewerManifestCache()
    const originalFetch = global.fetch
    let generated = 1796767200
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        ...sampleManifest,
        generated,
      }),
    })) as unknown as typeof fetch
    global.fetch = fetchMock

    try {
      const first = await fetchRainViewerManifest()
      expect(first.generated).toBe(1796767200)
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('weather-maps.json'),
        expect.objectContaining({ cache: 'no-store' }),
      )

      // Within the 2-minute TTL window, returns cached fresh manifest.
      generated = 1796767800
      jest.advanceTimersByTime(60_000)
      const cached = await fetchRainViewerManifest()
      expect(cached.generated).toBe(1796767200)
      expect(fetchMock).toHaveBeenCalledTimes(1)

      // Past the 2-minute TTL, blocks for a fresh manifest rather than serving stale frames.
      jest.advanceTimersByTime(61_000)
      const refreshed = await fetchRainViewerManifest()
      expect(refreshed.generated).toBe(1796767800)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      global.fetch = originalFetch
      clearRainViewerManifestCache()
      jest.useRealTimers()
    }
  })
})
