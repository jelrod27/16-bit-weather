import { act, fireEvent, render } from '@testing-library/react'
import WarningsAlertMap, { type AlertsFeatureCollection } from '@/components/warnings/warnings-alert-map'

jest.mock('ol/View', () => jest.fn())
jest.mock('ol/layer/Tile', () => jest.fn())
jest.mock('ol/layer/Vector', () => jest.fn(({ source }) => ({ getSource: () => source, setStyle: jest.fn() })))
jest.mock('ol/source/XYZ', () => jest.fn())
jest.mock('ol/source/Vector', () => class {
  features: object[] = []
  clear() { this.features = [] }
  addFeatures(features: object[]) { this.features.push(...features) }
})
jest.mock('ol/format/GeoJSON', () => class {
  readFeatures({ features }: AlertsFeatureCollection) {
    return features.map(({ properties }) => ({
      get: (name: string) => properties?.[name],
      getProperties: () => properties,
    }))
  }
})
jest.mock('ol/proj', () => ({ fromLonLat: (coords: number[]) => coords }))
jest.mock('ol/style', () => ({}))

const mockMaps: Array<{
  layers: object[]
  click: () => void
  dispose: jest.Mock
  fit: jest.Mock
}> = []

jest.mock('ol/Map', () => class {
  layers: object[]
  click = () => {}
  dispose = jest.fn()
  fit = jest.fn()
  getView() { return { fit: this.fit } }
  constructor(options: { layers: object[] }) {
    this.layers = options.layers
    mockMaps.push(this)
  }
  on(name: string, handler: (event: { pixel: number[] }) => void) {
    if (name === 'click') this.click = () => handler({ pixel: [15, 20] })
  }
  addLayer(layer: object) { this.layers.push(layer) }
  removeLayer(layer: object) { this.layers = this.layers.filter(item => item !== layer) }
  forEachFeatureAtPixel() {
    const overlay = this.layers[1] as { getSource(): { features: object[] } } | undefined
    return overlay?.getSource().features[0]
  }
  updateSize() {}
  setTarget() {}
})

it('keeps the warning overlay selectable with the latest callback after a parent rerender', () => {
  const observer = global.ResizeObserver
  global.ResizeObserver = jest.fn(() => ({ observe: jest.fn(), unobserve: jest.fn(), disconnect: jest.fn() }))
  try {
    const geoJson: AlertsFeatureCollection = {
      type: 'FeatureCollection',
      features: [{ properties: { id: 'warning' }, geometry: { type: 'Point', coordinates: [-104, 39] } }],
    }
    const first = jest.fn()
    const latest = jest.fn()
    const view = render(<WarningsAlertMap geoJson={geoJson} onSelectFeature={first} />)
    const map = mockMaps[mockMaps.length - 1]
    expect(map.layers).toHaveLength(2)
    view.rerender(<WarningsAlertMap geoJson={geoJson} onSelectFeature={latest} />)
    act(() => mockMaps[mockMaps.length - 1].click())
    expect(latest).toHaveBeenCalledWith({ id: 'warning' })
    expect(first).not.toHaveBeenCalled()
    expect(map.dispose).not.toHaveBeenCalled()
    view.unmount()
    expect(map.dispose).toHaveBeenCalledTimes(1)
  } finally {
    global.ResizeObserver = observer
  }
})

it('fits the same national extent on open and reset, without recentering on data refresh', () => {
  const observer = global.ResizeObserver
  global.ResizeObserver = jest.fn(() => ({ observe: jest.fn(), unobserve: jest.fn(), disconnect: jest.fn() }))
  try {
    const view = render(<WarningsAlertMap geoJson={null} />)
    const map = mockMaps[mockMaps.length - 1]
    expect(map.fit).toHaveBeenCalledWith([-125, 24, -66, 50], expect.any(Object))
    view.rerender(<WarningsAlertMap geoJson={{ type: 'FeatureCollection', features: [] }} />)
    expect(map.fit).toHaveBeenCalledTimes(1)
    fireEvent.click(view.getByRole('button', { name: 'Reset overview' }))
    expect(map.fit).toHaveBeenCalledTimes(2)
    expect(map.fit.mock.calls[1]).toEqual(map.fit.mock.calls[0])
  } finally {
    global.ResizeObserver = observer
  }
})
