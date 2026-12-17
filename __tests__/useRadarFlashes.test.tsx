import { act, renderHook } from '@testing-library/react'
import type Map from 'ol/Map'
import { useRadarFlashes } from '@/hooks/useRadarFlashes'

jest.mock('ol/proj', () => ({ transformExtent: (value: number[]) => value, fromLonLat: (value: number[]) => value }))
jest.mock('ol/Feature', () => class { setStyle() {} })
jest.mock('ol/geom/Point', () => class {})
jest.mock('ol/style', () => ({ Circle: class {}, Fill: class {}, Stroke: class {}, Style: class {} }))
jest.mock('ol/source/Vector', () => class {
  constructor(readonly options: unknown) {}
  dispose() {}
})
jest.mock('ol/layer/Vector', () => class {
  constructor(readonly options: unknown) {}
  dispose() {}
})

const originalFetch = global.fetch
afterEach(() => {
  global.fetch = originalFetch
  jest.useRealTimers()
})

it('wraps the layer and keeps it during a refresh only for the currently displayed frame', async () => {
  jest.useFakeTimers()
  const frame = 1718841600000
  const addLayer = jest.fn()
  const removeLayer = jest.fn()
  const view = {
    calculateExtent: () => [278, 27, 280, 29],
    getProjection: jest.fn(),
    getResolution: () => 1,
  }
  const map = { current: {
    getView: () => view, getSize: jest.fn(), on: jest.fn(), un: jest.fn(), addLayer, removeLayer,
  } as unknown as Map }
  const success = {
    ok: true, json: async () => ({ status: 'complete', through: frame, flashes: [[frame, -81, 28]] }),
  }
  let finish!: (response: { ok: boolean }) => void
  const network = jest.fn().mockResolvedValueOnce(success)
    .mockImplementation(() => new Promise(resolve => { finish = resolve }))
  global.fetch = network
  const { result, rerender, unmount } = renderHook(time => useRadarFlashes(map, time, false), { initialProps: frame })
  await act(async () => { result.current.setEnabled(true) })
  expect(network.mock.calls[0][0]).toContain('bbox=-82.00000,27.00000,-80.00000,29.00000')
  expect(addLayer.mock.calls[0][0].options.source.options.wrapX).toBe(true)
  await act(async () => { jest.advanceTimersByTime(30000) })
  expect(network).toHaveBeenCalledTimes(2)
  expect(result.current.message).toContain('1 flash')
  expect(removeLayer).not.toHaveBeenCalled()
  await act(async () => { finish({ ok: false }) })
  expect(result.current.message).toBe('Feed unavailable')
  expect(removeLayer).toHaveBeenCalledTimes(1)
  await act(async () => { jest.advanceTimersByTime(30000) })
  expect(result.current.message).toContain('Loading')
  expect(addLayer).toHaveBeenCalledTimes(1)
  await act(async () => { finish(success) })
  expect(result.current.message).toContain('1 flash')
  rerender(frame - 300000)
  expect(result.current.message).toContain('Loading')
  expect(removeLayer).toHaveBeenCalledTimes(2)
  unmount()
})
