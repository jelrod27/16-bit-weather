import {
  DEFAULT_RADAR_LAYERS,
  DEFAULT_RADAR_TILE_PREFERENCES,
  DEFAULT_RADAR_ZOOM,
  mergeRadarUrlParams,
  parseRadarUrlState,
  serializeRadarUrlParams,
} from '@/lib/radar/radar-url-state'

import { localRadarZoom } from '@/lib/radar/radar-camera'

describe('radar-url-state', () => {
  it('fits the same distance on different screen sizes and respects the renderer limit', () => {
    const phone = localRadarZoom(37.779, 390)
    const desktop = localRadarZoom(37.779, 1440)
    expect(phone).toBeCloseTo(9.54, 1)
    expect(desktop - phone).toBeCloseTo(Math.log2(1440 / 390))
    expect(localRadarZoom(0, 3840)).toBe(12)
    expect(parseRadarUrlState(new URLSearchParams('zoom=18')).zoom).toBe(12)
  })

  it('round-trips a paused latest observation and an independent camera for a US rain-only view', () => {
    const params = serializeRadarUrlParams({
      layers: DEFAULT_RADAR_LAYERS, preserveLayers: true, paused: true, frameIndex: 12,
      defaultFrameIndex: 12, frameCount: 25, zoom: 9.542, center: { latitude: 0, longitude: -121.87345 },
    })
    const merged = mergeRadarUrlParams(new URLSearchParams('lat=37&lon=-122&center=1,2&warning=abc'), params)
    expect(merged.get('lat')).toBe('37')
    expect(merged.get('warning')).toBe('abc')
    expect(parseRadarUrlState(merged)).toMatchObject({
      center: { latitude: 0, longitude: -121.87345 }, zoom: 9.542, frameIndex: 12,
      explicitLayers: true, layers: DEFAULT_RADAR_LAYERS,
    })
  })

  it.each(['0,', '1,2,3', '86,0', 'NaN,1', '0,181'])('ignores malformed center %s', center => {
    expect(parseRadarUrlState(new URLSearchParams({ center })).center).toBeNull()
  })

  it('returns defaults when radar params are absent', () => {
    expect(parseRadarUrlState(new URLSearchParams('location=Chicago'))).toEqual({
      layers: DEFAULT_RADAR_LAYERS,
      frameIndex: null,
      zoom: null,
      center: null,
      tilePreferences: DEFAULT_RADAR_TILE_PREFERENCES,
      explicitLayers: false,
    })
  })

  it('parses custom layers, frame, and zoom', () => {
    const parsed = parseRadarUrlState(new URLSearchParams('layers=precip,spc&frame=12&zoom=8'))
    expect(parsed.layers).toEqual({
      precipitation: true,
      alerts: false,
      spc: true,
      stormReports: false,
    })
    expect(parsed.frameIndex).toBe(12)
    expect(parsed.zoom).toBe(8)
  })

  it('ignores legacy simulated scheme params', () => {
    const parsed = parseRadarUrlState(new URLSearchParams('scheme=4&smooth=0'))

    expect(parsed.tilePreferences).toEqual({
      smooth: false,
      snow: true,
      coverage: false,
    })
  })

  it('keeps a regional zoom even when other params are defaults', () => {
    const params = serializeRadarUrlParams({
      layers: DEFAULT_RADAR_LAYERS,
      frameIndex: 48,
      zoom: DEFAULT_RADAR_ZOOM,
      frameCount: 49,
    })

    expect(params.get('layers')).toBeNull()
    expect(params.get('zoom')).toBe('7')
    expect(params.get('frame')).toBeNull()
  })

  it('serializes non-default layers, zoom, and historical frame', () => {
    const params = serializeRadarUrlParams({
      layers: {
        precipitation: true,
        alerts: false,
        spc: true,
        stormReports: false,
      },
      frameIndex: 10,
      zoom: 8,
      frameCount: 49,
    })

    expect(params.get('layers')).toBe('precip,spc')
    expect(params.get('zoom')).toBe('8')
    expect(params.get('frame')).toBe('10')
  })

  it('merges radar params without dropping location params', () => {
    const existing = new URLSearchParams('location=Chicago&lat=41.88&lon=-87.63')
    const radarParams = new URLSearchParams('layers=precip,spc&frame=3&zoom=9')
    const merged = mergeRadarUrlParams(existing, radarParams)

    expect(merged.get('location')).toBe('Chicago')
    expect(merged.get('lat')).toBe('41.88')
    expect(merged.get('layers')).toBe('precip,spc')
    expect(merged.get('frame')).toBe('3')
    expect(merged.get('zoom')).toBe('9')
  })

  it('removes a legacy scheme while preserving non-radar params', () => {
    const merged = mergeRadarUrlParams(
      new URLSearchParams('location=Chicago&scheme=4'),
      new URLSearchParams(),
    )

    expect(merged.get('location')).toBe('Chicago')
    expect(merged.has('scheme')).toBe(false)
  })

  it('preserves the final forecast frame index in shared URLs while omitting the default observed index', () => {
    const finalForecastParams = serializeRadarUrlParams({
      layers: DEFAULT_RADAR_LAYERS,
      frameIndex: 24,
      zoom: DEFAULT_RADAR_ZOOM,
      frameCount: 25,
      defaultFrameIndex: 12,
    })
    expect(finalForecastParams.get('frame')).toBe('24')
    expect(parseRadarUrlState(finalForecastParams).frameIndex).toBe(24)

    const defaultObservedParams = serializeRadarUrlParams({
      layers: DEFAULT_RADAR_LAYERS,
      frameIndex: 12,
      zoom: DEFAULT_RADAR_ZOOM,
      frameCount: 25,
      defaultFrameIndex: 12,
    })
    expect(defaultObservedParams.get('frame')).toBeNull()
  })
})
