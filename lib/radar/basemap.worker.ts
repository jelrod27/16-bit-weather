import { RadarBasemapFormat, type BasemapFeature } from './basemap-format'
import type { Extent } from 'ol/extent'

const format = new RadarBasemapFormat()

self.onmessage = ({ data, ports }: MessageEvent<{ bytes: ArrayBuffer; extent: Extent }>) => {
  const port = ports[0]
  try {
    const features = format.readFeatures(data.bytes, { extent: data.extent, featureProjection: 'EPSG:3857' })
    // Only plain data crosses the worker boundary. Keep the original IDs,
    // geometry parts and label properties used when panning or zooming.
    port.postMessage(features.map((feature): BasemapFeature => [
      feature.getType(), feature.getFlatCoordinates(), feature.getEnds() ?? [],
      feature.getStride(), feature.getProperties(), feature.getId(),
    ]))
  } catch {
    port.postMessage(null)
  } finally {
    port.close()
  }
}
