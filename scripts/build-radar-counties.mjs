/**
 * Offline data refresh. Use the pinned preprocessing command in lib/radar/README.md.
 * Only nonempty z5 tiles ship. A 16K extent keeps quantization below 77 m at the equator.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { feature } from 'topojson-client'

const topology = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const { edges, labels } = topology.objects
const counties = new Set(labels.geometries.map(point => point.properties.GEOID))
const published = new Set()
if (counties.size !== 3235 || labels.geometries.some(point => point.type !== 'Point' || !point.properties.NAMELSAD)) {
  throw new Error('Expected a named interior point for every 2025 Census county equivalent')
}
const extent = 16384
const zoom = 5
const options = { maxZoom: zoom, extent, tolerance: 0, buffer: 8 }
const lines = new GeoJSONVT(feature(topology, edges), options)
const names = new GeoJSONVT(feature(topology, labels), options)
const folder = 'public/maps/counties-2025'
mkdirSync(folder, { recursive: true })
const tiles = []
for (let x = 0; x < 2 ** zoom; x++) {
  for (let y = 0; y < 2 ** zoom; y++) {
    const boundaries = lines.getTile(zoom, x, y)
    const places = names.getTile(zoom, x, y)
    if (!boundaries?.features.length && !places?.features.length) continue
    const layers = {}
    if (boundaries?.features.length) layers.edges = boundaries
    if (places?.features.length) {
      layers.labels = places
      for (const point of places.features) published.add(point.tags.GEOID)
    }
    const name = x + '-' + y
    writeFileSync(folder + '/' + name + '.pbf', fromGeojsonVt(layers, { extent, version: 2 }))
    tiles.push(name)
  }
}
if (published.size !== counties.size) throw new Error('Some counties were lost during tiling')
writeFileSync('lib/radar/county-tiles.json', JSON.stringify(tiles) + '\n')
