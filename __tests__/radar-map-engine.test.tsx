import { useRef } from 'react'
import { act, render } from '@testing-library/react'
import { parseRadarUrlState } from '@/lib/radar'
import {
  SELECTED_LOCATION_LAYER_NAME,
  useRadarMapEngine,
  type UseRadarMapEngineProps,
  type UseRadarMapEngineResult,
} from '@/hooks/useRadarMapEngine'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

interface MockFeature {
  geometry?: { coordinates: number[]; setCoordinates: (next: number[]) => void }
  properties: Record<string, unknown>
  getGeometry: () => { coordinates: number[]; setCoordinates: (next: number[]) => void } | undefined
  getProperties: () => Record<string, unknown>
}

interface MockLayer {
  options: Record<string, unknown>
  props: Record<string, unknown>
  get: (key: string) => unknown
  set: (key: string, value: unknown) => void
  getSource: () => MockVectorSource | undefined
}

interface MockVectorSource {
  features: MockFeature[]
  addFeature: (feature: MockFeature) => void
  clear: () => void
  getFeatures: () => MockFeature[]
  getExtent: () => number[]
}

const mapState = {
  createdMaps: 0,
  layers: [] as MockLayer[],
  clickHandlers: [] as Array<(event: { pixel: [number, number] }) => void>,
  hitFeatures: [] as Array<{ feature: MockFeature; layer: MockLayer }>,
  setCenterCalls: [] as number[][],
  setZoomCalls: [] as number[],
  fitCalls: 0,
}

jest.mock('@/components/radar-v2/geography-styles', () => ({
  placeLabel: jest.fn(),
}))

jest.mock('@/components/radar-v2/radar-styles', () => ({
  selectedLocationStyle: [],
}))

jest.mock('ol/proj', () => ({
  fromLonLat: (coords: number[]) => [...coords],
}))

jest.mock('ol/geom/Point', () => ({
  __esModule: true,
  default: class MockPoint {
    coordinates: number[]
    constructor(coords: number[]) {
      this.coordinates = [...coords]
    }
    setCoordinates(next: number[]) {
      this.coordinates = [...next]
    }
  },
}))

jest.mock('ol/Feature', () => ({
  __esModule: true,
  default: class MockFeatureImpl {
    geometry: { coordinates: number[]; setCoordinates: (next: number[]) => void } | undefined
    properties: Record<string, unknown>
    constructor(props: Record<string, unknown> = {}) {
      this.geometry = props.geometry as typeof this.geometry
      this.properties = props
    }
    getGeometry() { return this.geometry }
    getProperties() { return this.properties }
  },
}))

jest.mock('ol/source/XYZ', () => ({
  __esModule: true,
  default: class MockXYZ {
    constructor(public options: Record<string, unknown>) {}
  },
}))

jest.mock('ol/layer/Tile', () => ({
  __esModule: true,
  default: class MockTileLayer {
    props: Record<string, unknown> = {}
    constructor(public options: Record<string, unknown>) {}
    get(key: string) { return this.props[key] }
    set(key: string, value: unknown) { this.props[key] = value }
    getSource() { return undefined }
  },
}))

jest.mock('ol/source/Vector', () => ({
  __esModule: true,
  default: class MockVectorSourceImpl {
    features: MockFeature[]
    constructor(options?: { features?: MockFeature[] }) {
      this.features = options?.features ? [...options.features] : []
    }
    addFeature(feature: MockFeature) { this.features.push(feature) }
    clear() { this.features = [] }
    getFeatures() { return this.features }
    getExtent() { return [-100, 30, -90, 40] }
  },
}))

jest.mock('ol/layer/Vector', () => ({
  __esModule: true,
  default: class MockVectorLayerImpl {
    props: Record<string, unknown> = {}
    constructor(public options: { source: MockVectorSource; zIndex?: number; style?: unknown }) {}
    get(key: string) { return this.props[key] }
    set(key: string, value: unknown) { this.props[key] = value }
    getSource() { return this.options.source }
  },
}))

jest.mock('ol/format/GeoJSON', () => ({
  __esModule: true,
  default: class MockGeoJSON {
    readFeatures(input: { properties?: Record<string, unknown> }) {
      return [{
        properties: input.properties ?? {},
        getGeometry: () => undefined,
        getProperties: () => input.properties ?? {},
      }]
    }
  },
}))

jest.mock('ol/style', () => ({
  Fill: class {},
  Stroke: class {},
  Style: class {},
}))

jest.mock('ol/View', () => ({
  __esModule: true,
  default: class MockView {
    constructor(public options: Record<string, unknown>) {}
    on() {}
    getCenter() { return this.options.center }
    getZoom() { return this.options.zoom }
    setCenter(coords: number[]) { mapState.setCenterCalls.push(coords) }
    setZoom(zoom: number) { mapState.setZoomCalls.push(zoom) }
    fit() { mapState.fitCalls += 1 }
  },
}))

jest.mock('ol/interaction/defaults', () => ({ defaults: jest.fn() }))

jest.mock('ol/Map', () => ({
  __esModule: true,
  default: class MockMap {
    view: unknown
    constructor(options: { layers: MockLayer[]; view: unknown }) {
      mapState.createdMaps += 1
      mapState.layers = [...options.layers]
      this.view = options.view
    }
    get() { return undefined }
    getView() { return this.view }
    addLayer(layer: MockLayer) { mapState.layers.push(layer) }
    removeLayer(layer: MockLayer) {
      mapState.layers = mapState.layers.filter((item) => item !== layer)
    }
    on(event: string, handler: (e: { pixel: [number, number] }) => void) {
      if (event === 'click') mapState.clickHandlers.push(handler)
    }
    forEachFeatureAtPixel(
      _pixel: [number, number],
      callback: (feature: MockFeature, layer: MockLayer) => unknown,
      options?: { layerFilter?: (layer: MockLayer) => boolean },
    ) {
      for (const entry of mapState.hitFeatures) {
        if (options?.layerFilter && !options.layerFilter(entry.layer)) continue
        const result = callback(entry.feature, entry.layer)
        if (result) return result
      }
      return undefined
    }
    updateSize() {}
    setTarget() {}
    dispose() {}
  },
}))

function findLocationLayer(): MockLayer | undefined {
  return mapState.layers.find((layer) => layer.get('name') === SELECTED_LOCATION_LAYER_NAME)
}

function Harness(props: Omit<UseRadarMapEngineProps, 'parsedUrlStateRef'> & {
  initialSearch?: string
  onResult: (result: UseRadarMapEngineResult) => void
}): React.JSX.Element {
  const parsedUrlStateRef = useRef(parseRadarUrlState(new URLSearchParams(props.initialSearch)))
  const result = useRadarMapEngine({ ...props, parsedUrlStateRef })
  props.onResult(result)
  return <div ref={result.mapRef} />
}

const sampleWarning: NWSAlertDetail = {
  id: 'https://api.weather.gov/alerts/urn:oid:test',
  event: 'Tornado Warning',
  severity: 'Extreme',
  certainty: 'Observed',
  urgency: 'Immediate',
  response: 'Shelter',
  sender: 'w-nws.webmaster@noaa.gov',
  headline: 'Tornado Warning issued',
  description: 'Take shelter now.',
  instruction: 'Move to an interior room.',
  areaDesc: 'Oklahoma County, OK',
  senderName: 'NWS Norman OK',
  sent: '2026-12-07T18:00:00Z',
  effective: '2026-12-07T18:00:00Z',
  expires: '2026-12-07T19:00:00Z',
  ends: '2026-12-07T19:00:00Z',
  status: 'Actual',
  messageType: 'Alert',
  hazard: { maxHail: null, maxWind: null, source: null, damageThreat: null },
  warningEventId: 'test-warning-1',
  vtecAction: 'NEW',
  vtecRaw: [],
  ugc: [],
  affectedZones: [],
  motion: null,
  geometry: {
    type: 'Polygon',
    coordinates: [[[-97.6, 35.4], [-97.4, 35.4], [-97.4, 35.6], [-97.6, 35.6], [-97.6, 35.4]]],
  },
}

describe('useRadarMapEngine selected-location marker', () => {
  beforeEach(() => {
    mapState.createdMaps = 0
    mapState.layers = []
    mapState.clickHandlers = []
    mapState.hitFeatures = []
    mapState.setCenterCalls = []
    mapState.setZoomCalls = []
    mapState.fitCalls = 0
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    }
  })

  it('fits a US overview without creating a center marker', () => {
    render(<Harness national latitude={39.8} longitude={-98.5} markerLocation={null} onResult={() => {}} />)
    expect(findLocationLayer()?.getSource()?.getFeatures()).toHaveLength(0)
    expect(mapState.fitCalls).toBe(1)
  })

  it('opens a shared view at the saved center and zoom while keeping the marker at the selected place', () => {
    let latest!: UseRadarMapEngineResult
    render(
      <Harness
        latitude={37.779}
        longitude={-121.978}
        initialSearch="center=37.8,-122.2&zoom=9.25"
        onResult={(result) => { latest = result }}
      />,
    )

    const view = latest.mapInstanceRef.current?.getView()
    expect(view?.getCenter()).toEqual([-122.2, 37.8])
    expect(view?.getZoom()).toBe(9.25)
    expect(findLocationLayer()?.getSource()?.getFeatures()[0].getGeometry()?.coordinates).toEqual([-121.978, 37.779])
  })

  it('creates one marker layer per map instance, accepts 0/0 coordinates, updates without snapping view, and clears on null', () => {
    let latest: UseRadarMapEngineResult | null = null
    const { rerender } = render(
      <Harness latitude={0} longitude={0} onResult={(r) => { latest = r }} />,
    )

    expect(mapState.createdMaps).toBe(1)
    const layer = findLocationLayer()
    expect(layer).toBeDefined()
    expect(layer?.options.zIndex).toBe(750)
    expect(layer?.getSource()?.getFeatures()).toHaveLength(1)
    expect(layer?.getSource()?.getFeatures()[0].getGeometry()?.coordinates).toEqual([0, 0])

    // Updating markerLocation moves the feature in place without snapping the camera view.
    rerender(
      <Harness
        latitude={0}
        longitude={0}
        markerLocation={{ latitude: 40.714, longitude: -74.006 }}
        onResult={(r) => { latest = r }}
      />,
    )
    expect(mapState.createdMaps).toBe(1)
    expect(mapState.setCenterCalls).toHaveLength(0)
    expect(mapState.setZoomCalls).toHaveLength(0)
    expect(layer?.getSource()?.getFeatures()).toHaveLength(1)
    expect(layer?.getSource()?.getFeatures()[0].getGeometry()?.coordinates).toEqual([-74.006, 40.714])

    // Clearing the selection clears the feature.
    rerender(
      <Harness
        latitude={0}
        longitude={0}
        markerLocation={null}
        onResult={(r) => { latest = r }}
      />,
    )
    expect(layer?.getSource()?.getFeatures()).toHaveLength(0)
    expect(latest).not.toBeNull()
  })

  it('hides the marker for warning-only targets and anchors to an independent place when provided', () => {
    let latest: UseRadarMapEngineResult | null = null
    const { rerender } = render(
      <Harness
        selectedWarning={sampleWarning}
        latitude={35.5}
        longitude={-97.5}
        markerLocation={null}
        onResult={(r) => { latest = r }}
      />,
    )

    const layer = findLocationLayer()
    expect(layer?.getSource()?.getFeatures()).toHaveLength(0)
    expect(mapState.fitCalls).toBe(1)
    expect(mapState.layers.filter(item => item.get('name') === 'selectedWarning').map(item => item.options.zIndex)).toEqual([560, 720])

    rerender(
      <Harness
        selectedWarning={sampleWarning}
        latitude={35.5}
        longitude={-97.5}
        markerLocation={{ latitude: 35.47, longitude: -97.52 }}
        onResult={(r) => { latest = r }}
      />,
    )
    expect(layer?.getSource()?.getFeatures()).toHaveLength(1)
    expect(layer?.getSource()?.getFeatures()[0].getGeometry()?.coordinates).toEqual([-97.52, 35.47])
    expect(latest).not.toBeNull()
  })

  it('excludes the marker from click inspection and passes clicks through to underlying warnings', () => {
    const latest: { current: UseRadarMapEngineResult | null } = { current: null }
    render(
      <Harness
        latitude={35.47}
        longitude={-97.52}
        onResult={(r) => { latest.current = r }}
      />,
    )

    const markerLayer = findLocationLayer()!
    const markerFeature = markerLayer.getSource()!.getFeatures()[0]
    const warningLayer: MockLayer = {
      options: { zIndex: 700 },
      props: { name: 'alerts' },
      get: (key) => warningLayer.props[key],
      set: (key, value) => { warningLayer.props[key] = value },
      getSource: () => undefined,
    }
    const warningFeature: MockFeature = {
      properties: {
        id: 'okc-warning',
        event: 'Severe Thunderstorm Warning',
        headline: 'Severe Thunderstorm Warning in effect',
        areaDesc: 'Oklahoma County',
      },
      getGeometry: () => undefined,
      getProperties: () => warningFeature.properties,
    }

    // 1) Tapping the marker alone never opens a generic "Weather feature" card.
    mapState.hitFeatures = [{ feature: markerFeature, layer: markerLayer }]
    act(() => {
      mapState.clickHandlers[0]({ pixel: [100, 100] })
    })
    expect(latest.current?.inspector).toBeNull()

    // 2) Tapping the marker overlapping a warning polygon inspects the warning underneath.
    mapState.hitFeatures = [
      { feature: markerFeature, layer: markerLayer },
      { feature: warningFeature, layer: warningLayer },
    ]
    act(() => {
      mapState.clickHandlers[0]({ pixel: [100, 100] })
    })
    expect(latest.current?.inspector).toEqual({
      warningId: 'okc-warning',
      title: 'Severe Thunderstorm Warning',
      body: 'Severe Thunderstorm Warning in effect\n\nOklahoma County',
      link: null,
    })
  })
})
