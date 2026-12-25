/** @jest-environment node */
import VectorTile from 'ol/VectorTile'
import { basemapLoader } from '@/lib/radar/basemap-loader'

jest.mock('ol/render/Feature', () => class {})
jest.mock('ol/VectorTile', () => class {
  setLoader(start: () => void) { start() }
})

afterEach(() => { jest.restoreAllMocks() })

it.each(['request', 'bytes', 'worker'])('settles an aborted tile during %s', async phase => {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const originalWorker = globalThis.Worker
  globalThis.Worker = class {
    terminate() {}
    postMessage(_: unknown, [port]: MessagePort[]) { port.close(); abort() }
  } as unknown as typeof Worker
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    if (phase === 'request') {
      abort()
      throw controller.signal.reason
    }
    const response = new Response(new ArrayBuffer(0))
    if (phase === 'bytes') jest.spyOn(response, 'arrayBuffer').mockImplementation(async () => {
      abort()
      return new ArrayBuffer(0)
    })
    return response
  })
  try {
    const tile = Object.assign(Object.create(VectorTile.prototype), { onError: jest.fn(), setFeatures: jest.fn() })
    basemapLoader(controller.signal)!(tile, 'tile')
    await new Promise(resolve => setImmediate(resolve))
    expect(controller.signal.aborted).toBe(true)
    expect(tile.onError).toHaveBeenCalledTimes(1)
    expect(tile.setFeatures).not.toHaveBeenCalled()
  } finally {
    globalThis.Worker = originalWorker
  }
})
