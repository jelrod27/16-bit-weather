import type { SPCOutlookGeoJSON } from '@/lib/services/spc-outlook-service';

/**
 * Filter out features with empty GeometryCollections.
 * SPC returns these for "no risk" outlooks (e.g., "Less Than 2% All Areas").
 * OpenLayers crashes on empty GeometryCollections, so we strip them server-side
 * and pass the "no risk" label as metadata.
 */
export function filterEmptyGeometries(geojson: SPCOutlookGeoJSON) {
  const validFeatures: typeof geojson.features = [];
  let noRiskLabel: string | null = null;

  for (const feature of geojson.features) {
    const geom = feature.geometry;
    if (geom.type === 'GeometryCollection' && (!geom.geometries || geom.geometries.length === 0)) {
      if (!noRiskLabel && feature.properties.LABEL) {
        noRiskLabel = feature.properties.LABEL;
      }
      continue;
    }
    validFeatures.push(feature);
  }

  return {
    geojson: { ...geojson, features: validFeatures },
    noRiskLabel,
  };
}
