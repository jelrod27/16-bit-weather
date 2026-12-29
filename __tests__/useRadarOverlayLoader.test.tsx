import { flushSync } from 'react-dom'
import { act, renderHook, waitFor } from '@testing-library/react'
import {
  MANIFEST_REFRESH_MS,
  RADAR_OVERLAY_REFRESH_MS,
} from '@/components/radar-v2/radar-constants'
import {
  parseRadarUrlState,
  type RadarMetadata,
} from '@/lib/radar'
import {
  useRadarOverlayLoader,
  type UseRadarOverlayLoaderProps,
} from '@/hooks/useRadarOverlayLoader'

jest.mock('@/components/radar-v2/radar-styles', () => ({
  alertStyle: () => undefined,
  spcStyle: () => undefined,
  stormReportStyle: () => undefined,
}))
jest.mock('ol/TileState', () => ({ __esModule: true, default: { LOADED: 2 } }))
jest.mock('ol/layer/Tile', () => ({ __esModule: true, default: class TileLayer {
  visible = true
  constructor(private options: { source: unknown }) {}
  getSource() { return this.options.source }
  setSource(next: unknown) { this.options.source = next }
  setVisible(next: boolean) { this.visible = next }
  getVisible() { return this.visible }
  setOpacity() {}
} }))
jest.mock('ol/layer/Vector', () => ({ __esModule: true, default: class VectorLayer {} }))
jest.mock('ol/source/Vector', () => ({ __esModule: true, default: class VectorSource {} }))
jest.mock('ol/source/XYZ', () => ({ __esModule: true, default: class XYZ {
  private listeners = new Map<string, Set<(event: unknown) => void>>()
  constructor(private options: { url: string }) {}
  getKey() { return this.options.url }
  getTileGrid() { return null }
  setUrl(url: string) { this.options.url = url }
  on(type: string, listener: (event: unknown) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(listener)
  }
  un(type: string, listener: (event: unknown) => void) { this.listeners.get(type)?.delete(listener) }
  dispatchEvent(event: { type: string; tile: unknown }) {
    this.listeners.get(event.type)?.forEach((listener) => listener(event))
  }
} }))
jest.mock('ol/Feature', () => ({ __esModule: true, default: class Feature {} }))
jest.mock('ol/geom/Point', () => ({ __esModule: true, default: class Point {} }))
jest.mock('ol/format/GeoJSON', () => ({ __esModule: true, default: class GeoJSON {} }))
jest.mock('ol/proj', () => ({ fromLonLat: (coordinates: number[]) => coordinates }))

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

const metadata: RadarMetadata = {
  location: { lat: 35.47, lon: -97.52 },
  generatedAt: '2026-09-08T12:00:00.000Z',
  selectedProvider: {
    id: 'rainviewer',
    displayName: 'RainViewer Radar',
    shortName: 'RainViewer',
    coverage: 'global',
    protocol: 'xyz',
    attribution: 'RainViewer',
    refreshIntervalSeconds: 300,
    frameStepMinutes: 10,
    pastMinutes: 120,
    supportsAnimation: true,
    qualityTier: 'community',
    notes: ['Global composite radar tiles from RainViewer.'],
  },
  frames: [
    {
      timestamp: 1_788_868_800_000,
      isoTime: '2026-09-08T12:00:00.000Z',
      epochSeconds: 1_788_868_800,
      offsetMinutes: 0,
      isLive: true,
      tilePath: '/v2/radar/1788868800',
    },
  ],
  refreshIntervalSeconds: 300,
  legend: [],
  selectionReason: 'RainViewer global composite selected for US coverage region.',
  coverageRegion: 'us',
  rainviewer: {
    host: 'https://tilecache.rainviewer.com',
    generated: 1_788_868_800,
    version: '2.0',
    colorScheme: 2,
    smooth: true,
    snow: true,
    tileSize: 512,
  },
}

const props: UseRadarOverlayLoaderProps = {
  latitude: 35.47,
  longitude: -97.52,
  isFullPage: true,
  isWidget: false,
  parsedUrlStateRef: { current: parseRadarUrlState(new URLSearchParams()) },
  mapInstanceRef: { current: null },
  radarLayerRef: { current: null },
  coverageLayerRef: { current: null },
}

async function flushPromises() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('useRadarOverlayLoader refresh behavior', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    Reflect.deleteProperty(globalThis, 'fetch')
    jest.useRealTimers()
  })

  it('recovers an immediate first-tile failure when attaching the precipitation layer', async () => {
    Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true,
      value: jest.fn(async () => jsonResponse(metadata)),
    })
    const load = jest.fn()
    const map = {
      getSize: () => [100, 100],
      getView: () => ({ calculateExtent: () => [-1, -1, 1, 1], getResolution: () => 1 }),
      on: jest.fn(), un: jest.fn(), removeLayer: jest.fn(), updateSize: jest.fn(),
      getLayers: () => ({ getArray: () => [] }),
      addLayer: jest.fn((layer: { getSource(): { getKey(): string; dispatchEvent(event: { type: string; tile: unknown }): void } }) => {
        const source = layer.getSource()
        const failed = { key: source.getKey(), getKey: () => `${source.getKey()}/6/18/24`,
          getTileCoord: () => [6, 18, 24], getState: () => 3, load }
        load.mockImplementation(() => source.dispatchEvent({ type: 'tileloaderror', tile: failed }))
        // A fast proxy/image failure can arrive as soon as the layer is rendered.
        source.dispatchEvent({ type: 'tileloaderror', tile: failed })
      }),
    }
    const localProps: UseRadarOverlayLoaderProps = { ...props, isFullPage: false, isWidget: true,
      mapInstanceRef: { current: map as never }, radarLayerRef: { current: null }, coverageLayerRef: { current: null } }
    const { result, unmount } = renderHook(() => useRadarOverlayLoader(localProps))
    await flushPromises()
    expect(map.addLayer).toHaveBeenCalledTimes(1)
    expect(result.current.tileHealth).toBe('retrying')
    act(() => { jest.advanceTimersByTime(1000) })
    expect(load).toHaveBeenCalledTimes(1)
    act(() => { jest.advanceTimersByTime(2000) })
    expect(load).toHaveBeenCalledTimes(2)
    expect(result.current.tileHealth).toBe('unavailable')
    unmount()
    act(() => { jest.advanceTimersByTime(60_000) })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('serializes overlay polls and retains last-good data when refreshes fail', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    let metadataRequests = 0
    let overlayRequests = 0
    let releasePendingAlert: (response: Response) => void = () => undefined
    const pendingAlert = new Promise<Response>((resolve) => {
      releasePendingAlert = resolve
    })

    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input)

      if (url.includes('/api/radar/metadata')) {
        metadataRequests += 1
        return metadataRequests === 1
          ? jsonResponse(metadata)
          : jsonResponse({ error: 'temporarily unavailable' }, 503)
      }

      overlayRequests += 1
      if (overlayRequests === 4) return pendingAlert
      if (overlayRequests === 5 || overlayRequests === 6) {
        return jsonResponse({ error: 'temporarily unavailable' }, 503)
      }
      if (url.includes('/api/weather/alerts')) {
        return jsonResponse({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: null, properties: { event: 'Warning', effective: '2000-01-01T00:00Z', expires: '2099-01-01T00:00Z' } }],
        })
      }
      if (url.includes('/api/weather/spc-outlook')) {
        return jsonResponse({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: null, properties: { label: 'Marginal' } }],
        })
      }
      return jsonResponse({
        reports: [{
          category: 'hail',
          time: '2100',
          size: '1.00',
          location: 'Oklahoma City',
          state: 'OK',
          lat: 35.47,
          lon: -97.52,
          comments: 'Hail report',
          date: '2026-09-08',
        }],
      })
    })
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    })

    const { result, unmount } = renderHook(() => useRadarOverlayLoader(props))
    await flushPromises()

    await waitFor(() => {
      expect(result.current.metadata).toEqual(metadata)
      expect(result.current.alertsGeoJson?.features).toHaveLength(1)
      expect(result.current.spcGeoJson?.features).toHaveLength(1)
      expect(result.current.stormReports).toHaveLength(1)
    })

    await act(async () => {
      jest.advanceTimersByTime(RADAR_OVERLAY_REFRESH_MS)
      await Promise.resolve()
    })
    expect(overlayRequests).toBe(6)

    await act(async () => {
      jest.advanceTimersByTime(RADAR_OVERLAY_REFRESH_MS)
      await Promise.resolve()
    })
    expect(overlayRequests).toBe(6)

    releasePendingAlert(jsonResponse({ error: 'temporarily unavailable' }, 503))
    await flushPromises()

    await act(async () => {
      jest.advanceTimersByTime(MANIFEST_REFRESH_MS - (RADAR_OVERLAY_REFRESH_MS * 2))
      await Promise.resolve()
    })
    await flushPromises()

    expect(result.current.metadata).toEqual(metadata)
    expect(result.current.metadataError).toBe('Radar is temporarily unavailable. Try again shortly.')
    expect(result.current.alertsGeoJson).toBeNull()
    expect(result.current.alertNotice).toMatch(/unavailable/)
    expect(result.current.spcGeoJson?.features).toHaveLength(1)
    expect(result.current.stormReports).toHaveLength(1)

    const requestsBeforeUnmount = overlayRequests
    unmount()
    jest.advanceTimersByTime(RADAR_OVERLAY_REFRESH_MS * 2)
    expect(overlayRequests).toBe(requestsBeforeUnmount)
  })

  it('bounds recovery polling during an extended model outage', async () => {
    let reads = 0
    const load = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/radar/metadata')) {
        reads++
        return jsonResponse({ ...metadata, refreshIntervalSeconds: 30 })
      }
      return jsonResponse({ type: 'FeatureCollection', features: [], reports: [] })
    })
    Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: load })
    const { unmount } = renderHook(() => useRadarOverlayLoader(props))
    await flushPromises()
    await act(async () => { await jest.advanceTimersByTimeAsync(89_999) })
    expect(reads).toBe(2)
    await act(async () => { await jest.advanceTimersByTimeAsync(MANIFEST_REFRESH_MS) })
    expect(reads).toBe(3)
    await act(async () => { await jest.advanceTimersByTimeAsync(1) })
    expect(reads).toBe(4)
    unmount()
  })

  it('recovers a missing future layer early, then resumes normal polling', async () => {
    let reads = 0
    const load = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/radar/metadata')) {
        reads++
        return jsonResponse(reads === 1 ? { ...metadata, refreshIntervalSeconds: 30 } : metadata)
      }
      return jsonResponse({ type: 'FeatureCollection', features: [], reports: [] })
    })
    Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: load })
    const { unmount } = renderHook(() => useRadarOverlayLoader(props))
    await flushPromises()
    await act(async () => { await jest.advanceTimersByTimeAsync(30_000) })
    expect(reads).toBe(2)
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000) })
    expect(reads).toBe(2)
    unmount()
  })

  it('waits for a metadata refresh to settle before scheduling the next one', async () => {
    let metadataRequests = 0
    let releasePendingMetadata: (response: Response) => void = () => undefined
    const pendingMetadata = new Promise<Response>((resolve) => {
      releasePendingMetadata = resolve
    })

    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/radar/metadata')) {
        metadataRequests += 1
        return metadataRequests === 1 ? jsonResponse(metadata) : pendingMetadata
      }
      if (url.includes('/api/weather/alerts') || url.includes('/api/weather/spc-outlook')) {
        return jsonResponse({ type: 'FeatureCollection', features: [] })
      }
      return jsonResponse({ reports: [] })
    })
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    })

    const { result, unmount } = renderHook(() => useRadarOverlayLoader(props))
    await flushPromises()
    await waitFor(() => expect(result.current.metadata).toEqual(metadata))

    await act(async () => {
      jest.advanceTimersByTime(MANIFEST_REFRESH_MS)
      await Promise.resolve()
    })
    expect(metadataRequests).toBe(2)

    await act(async () => {
      jest.advanceTimersByTime(MANIFEST_REFRESH_MS)
      await Promise.resolve()
    })
    expect(metadataRequests).toBe(2)

    releasePendingMetadata(jsonResponse(metadata))
    await flushPromises()

    unmount()
    jest.advanceTimersByTime(MANIFEST_REFRESH_MS)
    expect(metadataRequests).toBe(2)
  })

  it('preserves pending tile loading across metadata refreshes and hides stale radar during coordinate resets', async () => {
    let releaseNextLocation: (response: Response) => void = () => undefined
    let metadataRequests = 0
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/api/radar/metadata')) {
          metadataRequests += 1
          if (metadataRequests <= 2) {
            return jsonResponse({ ...metadata, generatedAt: `2026-09-08T12:0${metadataRequests}:00.000Z` })
          }
          return new Promise<Response>((resolve) => { releaseNextLocation = resolve })
        }
        return jsonResponse({ type: 'FeatureCollection', features: [], reports: [] })
      }),
    })

    const map = {
      getSize: () => [100, 100],
      getView: () => ({ calculateExtent: () => [-1, -1, 1, 1], getResolution: () => 1 }),
      on: jest.fn(), un: jest.fn(), addLayer: jest.fn(), removeLayer: jest.fn(), updateSize: jest.fn(),
      getLayers: () => ({ getArray: () => [] }),
    }
    const radarLayerRef: { current: { getSource(): { getKey(): string; dispatchEvent(event: { type: string; tile: unknown }): void }; getVisible(): boolean } | null } = { current: null }
    const baseProps: UseRadarOverlayLoaderProps = {
      ...props,
      isFullPage: true,
      isWidget: false,
      mapInstanceRef: { current: map as never },
      radarLayerRef: radarLayerRef as never,
      coverageLayerRef: { current: null },
    }

    const { result, rerender, unmount } = renderHook(
      (hookProps: UseRadarOverlayLoaderProps) => useRadarOverlayLoader(hookProps),
      { initialProps: baseProps },
    )
    await flushPromises()
    expect(radarLayerRef.current?.getVisible()).toBe(true)

    // Start loading a tile, then trigger a 5-minute metadata-only refresh; loading must remain true.
    const source = radarLayerRef.current!.getSource()
    const loadingTile = { key: source.getKey(), getKey: () => `${source.getKey()}/6/18/24` }
    act(() => { source.dispatchEvent({ type: 'tileloadstart', tile: loadingTile }) })
    expect(result.current.isFrameLoading).toBe(true)

    await act(async () => {
      jest.advanceTimersByTime(MANIFEST_REFRESH_MS)
      await Promise.resolve()
    })
    await flushPromises()
    expect(metadataRequests).toBe(2)
    expect(result.current.isFrameLoading).toBe(true)

    act(() => { source.dispatchEvent({ type: 'tileloadend', tile: loadingTile }) })
    expect(result.current.isFrameLoading).toBe(false)

    // Switching coordinates resets metadata; stale precipitation layer must hide while pending.
    rerender({ ...baseProps, latitude: 41.88, longitude: -87.63 })
    await flushPromises()
    expect(result.current.metadata).toBeNull()
    expect(radarLayerRef.current?.getVisible()).toBe(false)

    releaseNextLocation(jsonResponse(metadata))
    await flushPromises()
    expect(radarLayerRef.current?.getVisible()).toBe(true)
    unmount()
  })

  it('keeps the latest frame when a scrub interrupts the switch to paused detail', async () => {
    const forecasts = ['0150', '0165'].map((lead, i) => ({
      ...metadata.frames[0], isLive: false, isForecast: true, offsetMinutes: 15 * (i + 1),
      tilePath: `/iem/hrrr::REFP-F${lead}-202609081000`,
    }))
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true, writable: true,
      value: jest.fn(async () => jsonResponse({ ...metadata, frames: [...metadata.frames, ...forecasts] })),
    })
    const map = {
      getSize: () => [100, 100],
      getView: () => ({ calculateExtent: () => [-1, -1, 1, 1], getResolution: () => 1 }),
      on: jest.fn(), un: jest.fn(), addLayer: jest.fn(), removeLayer: jest.fn(), updateSize: jest.fn(),
      getLayers: () => ({ getArray: () => [] }),
    }
    const localProps: UseRadarOverlayLoaderProps = {
      ...props,
      mapInstanceRef: { current: map as never },
      radarLayerRef: { current: null },
      coverageLayerRef: { current: null },
    }
    const { result, unmount } = renderHook(() => useRadarOverlayLoader(localProps))
    await flushPromises()
    act(() => {
      result.current.setIsPlaying(true)
      result.current.setFrameIndex(2)
    })
    const layer = localProps.radarLayerRef.current!
    const playback = layer.getSource()
    expect(playback?.getKey()).toContain('REFP-F0165')
    // Two discrete inputs can land before the passive source update commits.
    act(() => {
      flushSync(() => result.current.setIsPlaying(false))
      flushSync(() => result.current.setFrameIndex(1))
    })
    expect(result.current.frameIndex).toBe(1)
    expect(layer.getSource()).not.toBe(playback)
    expect(layer.getSource()?.getKey()).toContain('REFP-F0150')
    unmount()
  })

  it('attaches tile-health listeners before swapping sources from RainViewer to IEM HRRR', async () => {
    const hybridMetadata: RadarMetadata = {
      ...metadata,
      frames: [
        ...metadata.frames,
        {
          timestamp: 1_788_869_700_000,
          isoTime: '2026-09-08T12:15:00.000Z',
          epochSeconds: 1_788_869_700,
          offsetMinutes: 15,
          isLive: false,
          isForecast: true,
          tilePath: '/iem/hrrr::REFP-F0150-202609081000',
        },
      ],
    }
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: jest.fn(async () => jsonResponse(hybridMetadata)),
    })

    const retryLoad = jest.fn()
    const map = {
      getSize: () => [100, 100],
      getView: () => ({ calculateExtent: () => [-1, -1, 1, 1], getResolution: () => 1 }),
      on: jest.fn(), un: jest.fn(), addLayer: jest.fn(), removeLayer: jest.fn(), updateSize: jest.fn(),
      getLayers: () => ({ getArray: () => [] }),
    }
    const radarLayerRef: {
      current: {
        getSource(): { getKey(): string; dispatchEvent(event: { type: string; tile: unknown }): void }
        setSource(next: { getKey(): string; dispatchEvent(event: { type: string; tile: unknown }): void }): void
      } | null
    } = { current: null }

    const localProps: UseRadarOverlayLoaderProps = {
      ...props,
      isFullPage: false,
      isWidget: true,
      mapInstanceRef: { current: map as never },
      radarLayerRef: radarLayerRef as never,
      coverageLayerRef: { current: null },
    }
    const { result, unmount } = renderHook(() => useRadarOverlayLoader(localProps))
    await flushPromises()
    expect(result.current.tileHealth).toBe('healthy')

    // Intercept setSource on the attached layer to fire a fast tile error as soon as the HRRR source swaps in.
    const originalSetSource = radarLayerRef.current!.setSource.bind(radarLayerRef.current)
    radarLayerRef.current!.setSource = (next) => {
      originalSetSource(next)
      const failed = {
        key: next.getKey(),
        getKey: () => `${next.getKey()}/5/5/12`,
        getTileCoord: () => [5, 5, 12],
        getState: () => 3,
        load: retryLoad,
      }
      next.dispatchEvent({ type: 'tileloaderror', tile: failed })
    }

    act(() => { result.current.setFrameIndex(1) })
    await flushPromises()
    expect(result.current.tileHealth).toBe('retrying')

    act(() => { jest.advanceTimersByTime(1000) })
    expect(retryLoad).toHaveBeenCalledTimes(1)
    unmount()
  })
})
