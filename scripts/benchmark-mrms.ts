/**
 * Optional live collector, run with npx tsx scripts/benchmark-mrms.ts.
 * Supply --storm=lat,lon, --dry=lat,lon and --edge=lat,lon after inspecting
 * the current mosaic. The defaults identify locations, not weather conditions.
 */
import { observationCatalog } from '../lib/radar/nowcoast'
import { observationAt, SERVICES } from '../lib/radar/observation-time'

interface Sample {
  provider: 'rainviewer' | 'mrms'
  pass: 'first' | 'repeat'
  site: string
  valid: string
  bytes: number
  elapsed: number
  error?: string
}

function coordinates(site: string, defaults: number[]): number[] {
  const arg = process.argv.find(value => value.startsWith('--' + site + '='))
  const [lat, lon] = arg ? arg.split('=')[1].split(',').map(Number) : defaults
  if (!Number.isFinite(lat + lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Invalid coordinates')
  return [lat, lon]
}

function percentile(values: number[], quantile: number): number | null {
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * quantile) - 1] ?? null
}

async function collect(): Promise<void> {
  const [catalog, manifest] = await Promise.all([
    observationCatalog('radar'),
    fetch('https://api.rainviewer.com/public/weather-maps.json', { signal: AbortSignal.timeout(10000) })
      .then(response => response.json()) as Promise<{ radar: { past: { time: number; path: string }[] } }>,
  ])
  const product = catalog[0]
  if (!product?.times.length) throw new Error('Missing MRMS observation times')
  const captured = Date.now()
  const samples: Sample[] = []
  const frames = manifest.radar.past.slice(-3)
  const sites = { storm: [35.47, -97.52], dry: [37.78, -121.98], edge: [48.9, -106.7] }
  const pairs = frames.map(frame => {
    const time = frame.time * 1000
    const mrms = observationAt(product.times, time, 5)
    return { time, path: frame.path, mrms, offsetSeconds: mrms == null ? null : (time - mrms) / 1000 }
  })
  const views = []
  for (const [site, defaults] of Object.entries(sites)) {
    const [lat, lon] = coordinates(site, defaults)
    const radians = lat * Math.PI / 180
    const x = Math.floor((lon + 180) / 360 * 128)
    const y = Math.floor((1 - Math.asinh(Math.tan(radians)) / Math.PI) * 64)
    const half = Math.PI * 6378137
    const span = half / 64
    const bbox = [x * span - half, half - (y + 1) * span, (x + 1) * span - half, half - y * span]
    views.push({ site, lat, lon, x, y, bbox, metersPerPixel: span * Math.cos(radians) / 512 })
    for (const { time, path, mrms } of pairs) {
      if (mrms == null) continue
      if (!/^\/v2\/radar\/[a-z0-9]+$/i.test(path)) throw new Error('Unexpected frame path')
      const query = new URLSearchParams({
        SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: '1.3.0', FORMAT: 'image/png', TRANSPARENT: 'true',
        LAYERS: product.name, STYLES: '', CRS: 'EPSG:3857', WIDTH: '512', HEIGHT: '512',
        TIME: new Date(mrms).toISOString(), BBOX: bbox.join(','),
      })
      const urls = {
        rainviewer: 'https://tilecache.rainviewer.com' + path + '/512/7/' + x + '/' + y + '/2/1_1.png',
        mrms: SERVICES.radar + '?' + query,
      }
      for (const pass of ['first', 'repeat'] as const) {
        for (const provider of ['rainviewer', 'mrms'] as const) {
          const valid = new Date(provider === 'mrms' ? mrms : time).toISOString()
          const start = performance.now()
          let bytes = 0
          let error: string | undefined
          try {
            const res = await fetch(urls[provider], { signal: AbortSignal.timeout(10000), redirect: 'error' })
            const body = Buffer.from(await res.arrayBuffer())
            if (!res.ok || body.length < 24 || body.toString('ascii', 1, 4) !== 'PNG' ||
              body.readUInt32BE(16) !== 512 || body.readUInt32BE(20) !== 512) throw new Error('Missing 512px PNG, HTTP ' + res.status)
            bytes = body.length
          } catch (failure) {
            error = String(failure)
          }
          samples.push({ provider, pass, site, valid, bytes, elapsed: Math.round(performance.now() - start), error })
          await new Promise(resolve => setTimeout(resolve, 350))
        }
      }
    }
  }
  const summary = []
  for (const provider of ['rainviewer', 'mrms']) {
    for (const pass of ['first', 'repeat']) {
      const rows = samples.filter(s => s.provider === provider && s.pass === pass)
      const valid = rows.filter(s => !s.error)
      const ms = valid.map(s => s.elapsed)
      const meanBytes = valid.length ? valid.reduce((total, item) => total + item.bytes, 0) / valid.length : null
      summary.push({ provider, pass, n: ms.length, missing: rows.length - ms.length, medianMs: percentile(ms, 0.5),
        p95Ms: percentile(ms, 0.95), over500ms: ms.filter(t => t > 500).length, meanBytes,
        egressGBPer100kViewsAt12Frames: meanBytes == null ? null : meanBytes * 1200000 / 1e9 })
    }
  }
  console.log(JSON.stringify({ captured, latestMrms: product.times.at(-1), views, pairs, samples, summary }, null, 2))
}

void collect().catch(error => { console.error(error); process.exitCode = 1 })
