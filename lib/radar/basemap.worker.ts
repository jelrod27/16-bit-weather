import { radarStyleProperties } from './radar-geography'
import { RadarBasemapFormat, type BasemapFeature } from './basemap-format'
import type { Extent } from 'ol/extent'

const format = new RadarBasemapFormat()

self.onmessage = (event: MessageEvent<{ bytes: ArrayBuffer; extent: Extent }>) => {
  // The dedicated worker's implicit channel supplies an empty origin.
  // Reject foreign origins and require the private response port for this tile.
  if (event.origin !== '' && event.origin !== self.location.origin) return
  if (event.ports.length !== 1) return
  const { data, ports } = event
  const port = ports[0]
  try {
    const features = format.readFeatures(data.bytes, { extent: data.extent, featureProjection: 'EPSG:3857' })
    // Only plain data crosses the worker boundary. Keep the original IDs,
    // geometry parts and label properties used when panning or zooming.
    port.postMessage(features.map((feature): BasemapFeature => [
      feature.getType(), feature.getFlatCoordinates(), feature.getEnds() ?? [],
      feature.getStride(), radarStyleProperties(feature.getProperties()), feature.getId(),
    ]))
  } catch {
    port.postMessage(null)
  } finally {
    port.close()
  }
}
