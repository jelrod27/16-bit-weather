import RenderFeature from 'ol/render/Feature'
import VectorTile from 'ol/VectorTile'
import type { LoadFunction } from 'ol/Tile'
import type { BasemapFeature } from './basemap-format'

/** Decode busy city tiles off the UI thread while the radar player starts. */
export function basemapLoader(signal: AbortSignal): LoadFunction | undefined {
  let worker: Worker
  try {
    worker = new Worker(new URL('./basemap.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return undefined // Use the built-in OpenLayers loader.
  }

  const pending = new Set<() => void>()
  let failed = false
  const stop = () => {
    failed = true
    worker.terminate()
    for (const fallback of pending) fallback()
  }
  worker.onerror = event => {
    // The same bytes can be decoded locally. Don't surface the recovered
    // worker failure again as an uncaught error on window.
    event.preventDefault()
    stop()
  }
  signal.addEventListener('abort', stop, { once: true })

  return (tile, url) => {
    if (!(tile instanceof VectorTile)) return
    tile.setLoader((extent, _resolution, projection) => {
      void fetch(url, { signal }).then(async response => {
        if (!response.ok) throw new Error('Map tile unavailable')
        const bytes = await response.arrayBuffer()
        // OpenLayers keeps a queue slot until the tile reaches a terminal state.
        if (signal.aborted) return tile.onError()
        const { port1, port2 } = new MessageChannel()
        // Retain the original bytes for local decoding if the worker script
        // fails to load. Never request a tile twice for a worker failure.
        const finish = (rows?: BasemapFeature[] | null) => {
          port1.close()
          pending.delete(finish)
          if (signal.aborted) return tile.onError()
          try {
            tile.setFeatures(rows
              ? rows.map(row => new RenderFeature(...row))
              : tile.getFormat().readFeatures(bytes, { extent, featureProjection: projection }))
          } catch {
            tile.onError()
          }
        }
        if (failed) return finish()
        pending.add(finish)
        port1.onmessage = event => finish(event.data)
        port1.onmessageerror = () => finish()
        try {
          worker.postMessage({ bytes, extent }, [port2])
        } catch {
          finish()
        }
      }).catch(() => {
        tile.onError()
      })
    })
  }
}
