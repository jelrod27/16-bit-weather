import MVT from 'ol/format/MVT'
import { usesRadarFeature } from './radar-geography'
import type RenderFeature from 'ol/render/Feature'

export type BasemapFeature = ConstructorParameters<typeof RenderFeature>

// Terrain, borders and labels share one tile. Drop unused features before
// OpenLayers indexes them, regardless of which thread decodes the tile.
export class RadarBasemapFormat extends MVT {
  constructor() {
    super({ layers: ['water', 'waterway', 'landcover', 'boundary', 'transportation', 'place', 'transportation_name', 'water_name'] })
  }

  override readFeatures(...args: Parameters<MVT['readFeatures']>): ReturnType<MVT['readFeatures']> {
    return super.readFeatures(...args).filter(feature => usesRadarFeature(feature.getProperties()))
  }
}
