/**
 * Optional live collector, run with npx tsx scripts/benchmark-mrms.ts.
 * Supply --storm=lat,lon, --dry=lat,lon and --edge=lat,lon after inspecting
 * the current mosaic. The defaults identify locations, not weather conditions.
 */
import { observationCatalog } from '../lib/radar/nowcoast'
import { SERVICES } from '../lib/radar/observation-time'
import { buildRainViewerCoverageTileTemplate } from '../lib/radar/rainviewer/tile-url'
import { cadenceSeconds, distribution, matchFrames, nontransparentPixels, publicationBounds } from './mrms-samples'

interface Sample {
  provider: 'rainviewer' | 'mrms'
  pass: 'first' | 'repeat'
  site: string
  valid: string
  bytes: number
  elapsed: number
  nontransparentPixels?: number
  pixelError?: string
  error?: string
}

async function readTile(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' })
  const body = Buffer.from(await res.arrayBuffer())
  if (!res.ok || body.length < 24 || body.toString('ascii', 1, 4) !== 'PNG' ||
    body.readUInt32BE(16) !== 512 || body.readUInt32BE(20) !== 512) throw new Error('Missing 512px PNG, HTTP ' + res.status)
  return body
}

async function measurePixels(
  tiles: { sample: Sample; png: string }[],
  views: { site: string; x: number; y: number }[],
) {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    for (const { sample, png } of tiles) {
      try {
        sample.nontransparentPixels = await page.evaluate(nontransparentPixels, png)
      } catch (failure) {
        sample.pixelError = String(failure)
      }
    }
    const template = buildRainViewerCoverageTileTemplate('https://tilecache.rainviewer.com', { size: 512 }, false)
    const coverage = []
    for (const { site, x, y } of views) {
      const url = template.replace('{z}', '7').replace('{x}', String(x)).replace('{y}', String(y))
      try {
        const png = await readTile(url)
        const outsidePixels = await page.evaluate(nontransparentPixels, png.toString('base64'))
        coverage.push({ site, url, outsidePixels })
      } catch (failure) {
        coverage.push({ site, url, error: String(failure) })
      }
    }
    return coverage
  } finally {
    await browser.close()
  }
}

function coordinates(site: string, defaults: number[]): number[] {
  const arg = process.argv.find(value => value.startsWith('--' + site + '='))
  const [lat, lon] = arg ? arg.split('=')[1].split(',').map(Number) : defaults
  if (!Number.isFinite(lat + lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Invalid coordinates')
  return [lat, lon]
}

async function catalogs() {
  // Bound both requests, including time spent waiting on the slower provider.
  const started = Date.now()
  const [catalog, manifest] = await Promise.all([
    observationCatalog('radar'),
    fetch('https://api.rainviewer.com/public/weather-maps.json', { signal: AbortSignal.timeout(10000) })
      .then(response => response.json()) as Promise<{ generated: number; radar: { past: { time: number; path: string }[] } }>,
  ])
  const product = catalog[0]
  if (!product?.times.length) throw new Error('Missing MRMS observation times')
  if (!manifest.radar.past.length) throw new Error('Missing RainViewer observation times')
  return { product, manifest, started, captured: Date.now() }
}

async function playback(images: string[]) {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    return await page.evaluate(async data => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 512
      document.body.appendChild(canvas)
      const ctx = canvas.getContext('2d')!
      const times = []
      for (const png of data) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        const start = performance.now()
        const image = new Image()
        image.src = 'data:image/png;base64,' + png
        try {
          await image.decode()
        } catch {
          times.push(null)
          continue
        }
        ctx.drawImage(image, 0, 0)
        await new Promise(resolve => requestAnimationFrame(resolve))
        times.push(Math.round(performance.now() - start))
        await new Promise(resolve => setTimeout(resolve, Math.max(0, 500 - (performance.now() - start))))
      }
      return times
    }, images)
  } finally {
    await browser.close()
  }
}

async function collect(): Promise<void> {
  const { product, manifest, started, captured } = await catalogs()
  const samples: Sample[] = []
  const sites = { storm: [28, -81], dry: [36, -97], edge: [37.8, -69] }
  const pairs = matchFrames(manifest.radar.past.slice(-3), product.times)
  const tiles: { sample: Sample; png: string }[] = []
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
          const sample: Sample = { provider, pass, site, valid, bytes: 0, elapsed: 0 }
          try {
            const body = await readTile(urls[provider])
            sample.bytes = body.length
            if (pass === 'first') tiles.push({ sample, png: body.toString('base64') })
          } catch (failure) {
            sample.error = String(failure)
          }
          sample.elapsed = Math.round(performance.now() - start)
          samples.push(sample)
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
      summary.push({ provider, pass, ms: distribution(ms), missing: rows.length - ms.length,
        over500ms: ms.filter(t => t > 500).length, meanBytes,
        egressGBPer100kViewsAt12Frames: meanBytes == null ? null : meanBytes * 1200000 / 1e9 })
    }
  }
  const times = product.times
  const rv = manifest.radar.past.map(f => f.time * 1000)
  const cadence = { mrms: cadenceSeconds(times), rainviewer: cadenceSeconds(rv) }
  const images = (provider: Sample['provider']) => tiles.filter(t => t.sample.provider === provider).map(t => t.png)
  const playbackMs = process.argv.includes('--playback')
    ? { rainviewer: await playback(images('rainviewer')), mrms: await playback(images('mrms')) } : undefined
  const coverage = process.argv.includes('--pixels') ? await measurePixels(tiles, views) : undefined
  const publication = []
  if (process.argv.includes('--watch')) {
    let last = { started, completed: captured, mrms: times.at(-1)!, rainviewer: rv.at(-1)! }
    for (let i = 0; i < 12; i++) {
      await new Promise(resolve => setTimeout(resolve, 60000))
      const next = await catalogs()
      const current = { started: next.started, completed: next.captured, mrms: next.product.times.at(-1)!, rainviewer: next.manifest.radar.past.at(-1)!.time * 1000 }
      for (const provider of ['rainviewer', 'mrms'] as const) {
        const bounds = publicationBounds(
          { ...last, latest: last[provider] },
          { ...current, latest: current[provider] },
        )
        if (bounds) publication.push({ provider, ...bounds })
      }
      last = current
    }
  }
  const unmatchedFrames = pairs.filter(pair => pair.mrms == null).length
  console.log(JSON.stringify({ started, captured, times, rv, cadence, views, pairs, unmatchedFrames, samples, summary, playbackMs, coverage, publication }, null, 2))
}

void collect().catch(error => { console.error(error); process.exitCode = 1 })
