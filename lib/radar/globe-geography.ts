import { CITY_DATA } from '@/lib/cities'
import { COUNTY_OVERVIEW, HIGHWAY_WIDTH, RADAR_MAP } from './radar-geography'
import type { ExpressionSpecification, LayerSpecification, Map as GlobeMap } from 'maplibre-gl'

const source = 'geography'
const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']]
const labelPaint = { 'text-color': RADAR_MAP.label, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }
const font = ['Noto Sans Bold']
// Low-zoom planet tiles omit most US cities. Fill those gaps from the existing
// location catalog, leaving placement and collision detection to MapLibre.
const overviewCities = [
  'seattle-wa', 'denver-co', 'phoenix-az', 'houston-tx', 'dallas-tx', 'san-francisco-ca',
  'atlanta-ga', 'miami-fl', 'minneapolis-mn', 'boston-ma', 'new-orleans-la', 'portland-or',
  'washington-dc', 'kansas-city-mo', 'salt-lake-city-ut', 'oklahoma-city-ok', 'detroit-mi',
] as const

// The raster stays above the land and water until the first vector view is ready.
// Boundaries and place names sit above precipitation but below hazard outlines.
const terrain: LayerSpecification[] = [
  { id: 'land', type: 'background', paint: { 'background-color': RADAR_MAP.land } },
  {
    id: 'parks', type: 'fill', source, 'source-layer': 'landcover',
    filter: ['in', 'class', 'wood', 'grass'],
    paint: { 'fill-color': RADAR_MAP.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0, 4, 1] },
  },
  {
    id: 'water', type: 'fill', source, 'source-layer': 'water',
    paint: { 'fill-color': RADAR_MAP.water },
  },
  {
    id: 'highways', type: 'line', source, 'source-layer': 'transportation', minzoom: 2.5,
    filter: ['in', 'class', 'motorway', 'trunk', 'primary'],
    paint: {
      'line-color': ['match', ['get', 'class'], 'primary', RADAR_MAP.primary, RADAR_MAP.highway],
      'line-width': ['interpolate', ['linear'], ['zoom'], 2.5, 0.6, 4, HIGHWAY_WIDTH],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 2.5, 0, 4, 1],
    },
  },
]
const references: LayerSpecification[] = [
  {
    id: 'oceans', type: 'symbol', source, 'source-layer': 'water_name',
    filter: ['in', 'class', 'ocean', 'sea'],
    layout: {
      'text-field': name, 'text-font': font, 'text-size': 15,
      'text-max-width': 5, 'text-letter-spacing': 0.16, 'text-padding': 24,
    },
    paint: { 'text-color': '#f1f8ff', 'text-opacity': 0.85, 'text-halo-width': 0.6, 'text-halo-color': '#739ac4' },
  },
  {
    id: 'borders', type: 'line', source, 'source-layer': 'boundary',
    filter: ['all', ['==', 'admin_level', 2], ['!=', 'maritime', 1]],
    paint: { 'line-color': RADAR_MAP.border, 'line-width': 1.6 },
  },
  {
    id: 'state-halo', type: 'line', source, 'source-layer': 'boundary',
    filter: ['all', ['==', 'admin_level', 4], ['!=', 'maritime', 1]],
    paint: { 'line-color': 'rgba(255,255,255,0.94)', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.8, 4, 3.6] },
  },
  {
    id: 'states', type: 'line', source, 'source-layer': 'boundary',
    filter: ['all', ['==', 'admin_level', 4], ['!=', 'maritime', 1]],
    paint: { 'line-color': RADAR_MAP.state, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.65, 4, 1.9] },
  },
  {
    id: 'state-names', type: 'symbol', source, 'source-layer': 'place', minzoom: 3,
    filter: ['==', 'class', 'state'],
    layout: { 'text-field': name, 'text-font': font, 'text-size': 13, 'text-padding': 6 },
    paint: labelPaint,
  },
  {
    id: 'city-points', type: 'circle', source, 'source-layer': 'place', minzoom: 1.5,
    filter: ['all', ['==', 'class', 'city'], ['<=', 'rank', 4]],
    paint: { 'circle-color': RADAR_MAP.label, 'circle-radius': 1.7, 'circle-stroke-width': 0.7, 'circle-stroke-color': '#fff' },
  },
  {
    id: 'us-cities', type: 'symbol', source: 'overview-cities', minzoom: 1.5, maxzoom: 3,
    layout: { 'text-field': name, 'text-font': font, 'text-size': 12, 'text-padding': 7 },
    paint: labelPaint,
  },
  {
    id: 'cities', type: 'symbol', source, 'source-layer': 'place', minzoom: 1.5,
    filter: ['==', 'class', 'city'],
    layout: {
      'text-field': name, 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 12, 4, 17],
      'text-padding': 5, 'symbol-sort-key': ['get', 'rank'],
      'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.35,
    },
    paint: labelPaint,
  },
  {
    id: 'countries', type: 'symbol', source, 'source-layer': 'place',
    filter: ['==', 'class', 'country'],
    layout: {
      'text-field': name, 'text-font': font, 'text-size': 15, 'text-max-width': 5,
      'text-padding': 8, 'symbol-sort-key': ['get', 'rank'],
    },
    paint: { ...labelPaint, 'text-halo-width': 2 },
  },
]

export const FIRST_REFERENCE_LAYER = 'county-outlines'

export function createGlobeGeography(map: GlobeMap, onGeographyError: () => void): (template: string | undefined, states: boolean, counties: boolean) => void {
  let current: string | undefined
  map.on('sourcedata', event => {
    if (!current || event.sourceId !== source || event.tile?.state !== 'loaded') return
    // MapLibre treats a vector 404 as loaded, but only decoded tiles (even
    // empty ones) have a feature index. Keep the raster for missing tiles.
    if (!event.tile.latestFeatureIndex) {
      onGeographyError()
      return
    }
    if (event.isSourceLoaded) map.setLayoutProperty('basemap', 'visibility', 'none')
  })
  // County coverage is independent of the optional planet tiles. MapLibre's
  // zoom is one below the shared 256px zoom used by the local map.
  map.once('load', () => {
    map.addSource('counties', {
      type: 'vector', tiles: [window.location.origin + COUNTY_OVERVIEW],
      minzoom: 2, maxzoom: 2, bounds: [-180, 0, 0, 85],
    })
    map.addLayer({
      id: FIRST_REFERENCE_LAYER, type: 'line', source: 'counties', 'source-layer': 'edges',
      minzoom: 2.5, layout: { visibility: 'none' },
      paint: {
        'line-color': RADAR_MAP.county, 'line-width': 0.8,
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 2.5, 0, 3, 0.16, 4, 0.38],
      },
    })
  })
  return (template, states, counties) => {
    map.setLayoutProperty(FIRST_REFERENCE_LAYER, 'visibility', counties ? 'visible' : 'none')
    if (current !== template) {
      if (current) {
        map.setLayoutProperty('basemap', 'visibility', 'visible')
        for (const layer of [...terrain, ...references]) map.removeLayer(layer.id)
        map.removeSource(source)
        map.removeSource('overview-cities')
      }
      // Reserve space around the pin even when its city is absent from
      // low-zoom tiles. Raster fallback needs no external glyph requests.
      if (map.getLayer('marker-name')) map.setLayoutProperty('marker-name', 'visibility', template ? 'visible' : 'none')
      current = template
      if (template) {
        map.addSource(source, { type: 'vector', tiles: [template], maxzoom: 14 })
        map.addSource('overview-cities', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: overviewCities.map(key => {
              const { name, lon, lat } = CITY_DATA[key]
              return { type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [lon, lat] } }
            }),
          },
        })
        for (const layer of terrain) map.addLayer(layer, 'basemap')
        for (const layer of references) map.addLayer(layer, 'reports')
      }
    }
    if (current) {
      for (const id of ['state-halo', 'states']) map.setLayoutProperty(id, 'visibility', states ? 'visible' : 'none')
    }
  }
}
