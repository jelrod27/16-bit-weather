import { act, renderHook } from '@testing-library/react'
import type Map from 'ol/Map'
import { useRadarObservation } from '@/hooks/useRadarObservation'

jest.mock('@/hooks/useRemoteData', () => ({
  useRemoteData: () => ({ data: [{ name: 'infrared', times: [60000] }] }),
}))
jest.mock('ol/source/ImageWMS', () => class {
  handlers: Record<string, unknown> = {}
  on(name: string, fn: unknown) { this.handlers[name] = fn }
  un(name: string) { delete this.handlers[name] }
  dispose() {}
})
jest.mock('ol/layer/Image', () => class {
  visible = false
  setVisible(visible: boolean) { this.visible = visible }
  setSource(source: unknown) { Object.assign(this, { source }) }
  setOpacity() {}
  dispose() {}
})

function setup() {
  const addLayer = jest.fn()
  const map = { current: { addLayer, removeLayer: jest.fn() } as unknown as Map }
  const camera = { latitude: 37, longitude: -122, zoom: 9 }
  const hook = renderHook(() => useRadarObservation('satellite', map, camera, 60000, false))
  act(() => hook.result.current.setEnabled(true))
  const layer = addLayer.mock.calls[0][0]
  const source = layer.source
  function send(name: string, image: object) {
    act(() => source.handlers[name]({ image }))
  }
  return { ...hook, layer, source, send }
}

beforeEach(() => { jest.useFakeTimers() })
afterEach(() => { jest.useRealTimers() })

it('ignores superseded image events and lets the current image recover after a timeout', () => {
  const { layer, source, result, send } = setup()
  const old = {}
  const current = {}
  source.image = old
  send('imageloadstart', old)
  act(() => jest.advanceTimersByTime(5000))
  source.image = current
  send('imageloadstart', current)
  send('imageloadend', old)
  act(() => jest.advanceTimersByTime(5000))
  expect(layer.visible).toBe(true)
  expect(result.current.message).toContain('Loading')
  act(() => jest.advanceTimersByTime(5000))
  expect(layer.visible).toBe(false)
  expect(result.current.message).toBe('Image unavailable')
  send('imageloadend', current)
  send('imageloadstart', old)
  send('imageloaderror', old)
  expect(layer.visible).toBe(true)
  expect(result.current.message).toContain('UTC')
  expect(jest.getTimerCount()).toBe(0)
})

it('hides a failed image and cancels pending work when disabled', () => {
  const { source, layer, send, result } = setup()
  source.image = {}
  send('imageloadstart', source.image)
  send('imageloaderror', source.image)
  expect(layer.visible).toBe(false)
  expect(result.current.message).toBe('Image unavailable')
  send('imageloadstart', source.image)
  act(() => result.current.setEnabled(false))
  expect(source.handlers).toEqual({})
  expect(jest.getTimerCount()).toBe(0)
})
