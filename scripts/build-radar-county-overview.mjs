// Derive lightweight, unlabeled z2 outlines from the shipped Census z5 tiles.
// Keep the same shared edges, simplifying to roughly one pixel at radar zoom 6.
import { readFileSync, writeFileSync } from 'node:fs'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import Feature from 'ol/Feature.js'
import MVT from 'ol/format/MVT.js'

const folder = 'public/maps/counties-2025'
const tiles = JSON.parse(readFileSync('lib/radar/county-tiles.json', 'utf8'))
const reader = new MVT({ featureClass: Feature, layers: ['edges'] })
const extent = 8192
const children = 2 ** (5 - 2)
const scale = extent / children / 16384

// Include an empty tile in the northeast corner of the source bounds so
// panning over Canada doesn't generate a missing-tile error.
for (const x of [0, 1]) {
  for (const y of [0, 1]) {
    const lines = []
    for (const name of tiles) {
      const [i, j] = name.split('-').map(Number)
      if (Math.floor(i / children) !== x || Math.floor(j / children) !== y) continue
      const data = readFileSync(folder + '/' + name + '.pbf')
      const dx = (i % children) * extent / children
      const dy = (j % children) * extent / children
      for (const feature of reader.readFeatures(data)) {
        const geometry = feature.getGeometry().simplify(2 / scale)
        const parts = geometry.getType() === 'LineString' ? [geometry.getCoordinates()] : geometry.getCoordinates()
        for (const part of parts) {
          const line = part.map(([u, v]) => [dx + Math.round(u * scale), dy + Math.round(v * scale)])
          if (line.some(([u, v]) => u !== line[0][0] || v !== line[0][1])) lines.push(line)
        }
      }
    }
    const features = lines.length ? [{ type: 2, geometry: lines, tags: {} }] : []
    writeFileSync(folder + '/overview-' + x + '-' + y + '.pbf', fromGeojsonVt({ edges: { features } }, { extent, version: 2 }))
  }
}
