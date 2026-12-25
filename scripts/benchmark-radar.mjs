/**
 * Compare a matched observation pair. With --capture, stdout is one portable
 * JSON fixture. No network response can select a local path or overwrite a file.
 */
import { gunzipSync } from 'node:zlib'

const capture = process.argv.includes('--capture')
const samples = {}

async function sample(name, url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' })
  if (!response.ok) throw new Error(name + ' returned HTTP ' + response.status)
  let data = Buffer.from(await response.arrayBuffer())
  if (name.endsWith('.png') && (data.length < 24 || data.toString('ascii', 1, 4) !== 'PNG')) {
    throw new Error('Invalid PNG ' + name)
  }
  if (capture && (name.startsWith('radar-') || name.startsWith('map-'))) {
    if (data[0] === 31 && data[1] === 139) data = gunzipSync(data, { maxOutputLength: 16_777_216 })
    samples[name] = data.toString('base64')
  }
  return data
}

const weather = JSON.parse(await sample('weather.json', 'https://api.rainviewer.com/public/weather-maps.json'))
const { tiles } = JSON.parse(await sample('tilejson.json', 'https://tiles.openfreemap.org/planet'))
if (!/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(tiles[0])) {
  throw new Error('Unexpected OpenFreeMap template')
}
const frame = weather.radar.past.at(-1)
if (!/^\/v2\/radar\/[a-z0-9]+$/i.test(frame.path)) throw new Error('Invalid radar path')
const iso = new Date(frame.time * 1000).toISOString()
const stamp = iso.slice(0, 16).replace(/\D/g, '')
const archive = 'https://iem.weather.im/archive/data/' + iso.slice(0, 10).replaceAll('-', '/') + '/GIS/uscomp/'
const mosaic = 'n0q_' + stamp
const image = await sample(mosaic + '.png', archive + mosaic + '.png')
const world = (await sample(mosaic + '.wld', archive + mosaic + '.wld')).toString().trim().split(/\s+/).map(Number)
const [dx, , , dy, west, north] = world
const width = image.readUInt32BE(16)
const height = image.readUInt32BE(20)
if (!world.every(Number.isFinite) || world.length !== 6 || dx <= 0 || dy >= 0) throw new Error('Invalid IEM georeference')
const grid = { iso, width, height, mosaicBytes: image.length, dx, dy }
console.error(grid)

for (const [city, lat, lon, z, x0, y0] of [
  ['Seattle', 47.6062, -122.3321, 9, 80, 177],
  ['San Ramon', 37.779, -121.978, 10, 163, 394],
]) {
  if (lon < west || lon > west + dx * width || lat > north || lat < north + dy * height) {
    throw new Error(city + ' outside the IEM mosaic')
  }
  const radians = lat * Math.PI / 180
  const x = Math.floor((lon + 180) / 360 * 128)
  const y = Math.floor((1 - Math.asinh(Math.tan(radians)) / Math.PI) * 64)
  const tile = await sample('radar-7-' + x + '-' + y + '.png',
    'https://tilecache.rainviewer.com' + frame.path + '/512/7/' + x + '/' + y + '/2/1_1.png')
  const meters = 40075017 / 360
  const rainViewerM = 40075017 * Math.cos(radians) / (128 * tile.readUInt32BE(16))
  const iemM = [dx * meters * Math.cos(radians), -dy * meters]
  console.error({ city, rainViewerM: Math.round(rainViewerM), tileBytes: tile.length, iemM: iemM.map(Math.round) })
  if (!capture) continue
  // Include parent tiles for compact maps between whole zoom levels.
  for (const scale of [1, 2]) {
    const level = scale === 1 ? z : z - 1
    for (let col = Math.floor(x0 / scale); col <= Math.floor((x0 + 3) / scale); col++) {
      for (let row = Math.floor(y0 / scale); row <= Math.floor((y0 + 2) / scale); row++) {
        const name = 'map-' + level + '-' + col + '-' + row + '.pbf'
        const url = tiles[0].replace('{z}', level).replace('{x}', col).replace('{y}', row)
        await sample(name, url)
      }
    }
  }
}
if (capture) process.stdout.write(JSON.stringify({ grid, samples }) + '\n')
