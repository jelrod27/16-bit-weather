import { CITY_DATA } from '@/lib/cities'
import type { ExpressionSpecification, LayerSpecification, Map as GlobeMap } from 'maplibre-gl'

const source = 'geography'
const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']]
const labelPaint = { 'text-color': '#191d24', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }
const font = ['Noto Sans Regular']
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
  { id: 'land', type: 'background', paint: { 'background-color': '#faf9f5' } },
  {
    id: 'water', type: 'fill', source, 'source-layer': 'water',
    paint: { 'fill-color': '#a2ccf8', 'fill-outline-color': '#849fb9' },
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
    paint: { 'line-color': '#92979c', 'line-width': 1 },
  },
  {
    id: 'states', type: 'line', source, 'source-layer': 'boundary',
    filter: ['all', ['==', 'admin_level', 4], ['!=', 'maritime', 1]],
    paint: { 'line-color': '#b9b8b3', 'line-width': 0.8 },
  },
  {
    id: 'city-points', type: 'circle', source, 'source-layer': 'place', minzoom: 1.5,
    filter: ['all', ['==', 'class', 'city'], ['<=', 'rank', 4]],
    paint: { 'circle-color': '#22242a', 'circle-radius': 1.7, 'circle-stroke-width': 0.7, 'circle-stroke-color': '#fff' },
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
      'text-field': name, 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 12, 4, 15],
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

export const FIRST_REFERENCE_LAYER = references[0].id

export function createGlobeGeography(map: GlobeMap, onGeographyError: () => void): (template: string | undefined, states: boolean) => void {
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
  return (template, states) => {
    if (current !== template) {
      if (current) {
        map.setLayoutProperty('basemap', 'visibility', 'visible')
        for (const layer of [...terrain, ...references]) map.removeLayer(layer.id)
        map.removeSource(source)
        map.removeSource('overview-cities')
      }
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
    if (current) map.setLayoutProperty('states', 'visibility', states ? 'visible' : 'none')
  }
}
