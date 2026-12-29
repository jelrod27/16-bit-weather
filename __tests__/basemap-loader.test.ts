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

it('handles a failed worker script locally for pending and subsequent tiles', async () => {
  const originalWorker = globalThis.Worker
  const failure = new Event('error', { cancelable: true })
  const terminate = jest.fn()
  globalThis.Worker = class {
    terminate = terminate
    onerror!: (event: Event) => void
    postMessage(_: unknown, [port]: MessagePort[]) {
      port.close()
      queueMicrotask(() => this.onerror(failure))
    }
  } as unknown as typeof Worker
  const fetchTile = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new Uint8Array([1])))
  const readFeatures = jest.fn(() => ['local'])
  try {
    const load = basemapLoader(new AbortController().signal)!
    for (const url of ['first', 'second']) {
      const tile = Object.assign(Object.create(VectorTile.prototype), {
        getFormat: () => ({ readFeatures }), onError: jest.fn(), setFeatures: jest.fn(),
      })
      load(tile, url)
      await new Promise(resolve => setImmediate(resolve))
      expect(tile.setFeatures).toHaveBeenCalledWith(['local'])
      expect(tile.onError).not.toHaveBeenCalled()
    }
    expect(failure.defaultPrevented).toBe(true)
    expect(terminate).toHaveBeenCalledTimes(1)
    expect(fetchTile).toHaveBeenCalledTimes(2)
  } finally {
    globalThis.Worker = originalWorker
  }
})
