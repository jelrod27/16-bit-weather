import { readFileSync } from 'node:fs'
import type { Frame, Page } from '@playwright/test'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { test, expect } from './fixtures'
import { setupStableApp, stubRadarApis, waitForRadarToLoad } from '../fixtures/utils'

async function stubVectorMap(page: Page): Promise<string[]> {
  const requests: string[] = []
  const borders = new GeoJSONVT({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[-122.05, 37.7], [-122.05, 37.9]] },
    properties: { admin_level: 4 },
  })
  const places = new GeoJSONVT({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-121.98, 37.70] },
    properties: { class: 'town', rank: 10, name: 'Dublin' },
  })
  await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
    json: { tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'] },
  }))
  await page.route('https://tiles.openfreemap.org/planet/test/**', route => {
    requests.push(route.request().url())
    const [z, x, y] = new URL(route.request().url()).pathname.replace('.pbf', '').split('/').slice(-3).map(Number)
    const tile = places.getTile(z, x, y)
    const boundary = borders.getTile(z, x, y)
    const body = Buffer.from(fromGeojsonVt({ ...(tile ? { place: tile } : {}), ...(boundary ? { boundary } : {}) }))
    return route.fulfill({ body, contentType: 'application/x-protobuf' })
  })
  return requests
}

test('keeps a separate vector label canvas above opaque precipitation', async ({ page }) => {
  await setupStableApp(page)
  await stubRadarApis(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stubVectorMap(page)
  const rain = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const paint = canvas.getContext('2d')!
    paint.fillStyle = '#075a99'
    paint.fillRect(0, 0, 512, 512)
    return canvas.toDataURL().split(',')[1]
  })
  await page.route('**/api/radar/tile/**', route => route.fulfill({
    contentType: 'image/png', body: Buffer.from(rain, 'base64'),
  }))
  await page.goto('/radar?lat=37.779&lon=-121.978&layers=precip&frame=4&zoom=11')
  await waitForRadarToLoad(page)
  await expect(page.locator('.radar-precip-layer ~ .radar-labels canvas')).toBeVisible()
  await expect.poll(() => page.locator('.radar-labels canvas').evaluate(element => {
    const canvas = element as HTMLCanvasElement
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 150) count++
    return count
  })).toBeGreaterThan(40)
  await expect(page.locator('.radar-basemap-layer')).toHaveCount(0)
  await expect(page.locator('.radar-precip-layer ~ .radar-states canvas')).toBeVisible()
  await page.getByRole('button', { name: /layers|radar controls/i }).first().click()
  await page.getByLabel('State borders').uncheck()
  await page.getByLabel('Background', { exact: false }).selectOption('dark')
  await page.getByLabel('Label size').selectOption('1')
  await expect(page.locator('.radar-states')).toHaveCount(0)
  await expect(page).toHaveURL(/states=0/)
  await page.reload()
  await waitForRadarToLoad(page)
  await expect(page.locator('.radar-labels canvas')).toBeVisible()
  await expect(page.locator('.radar-states')).toHaveCount(0)
  await expect(page).toHaveURL(/basemap=dark/)
  await page.getByRole('button', { name: 'Layers', exact: true }).click()
  const overview = page.getByRole('link', { name: 'US overview' })
  const params = new URL(await overview.getAttribute('href') ?? '', page.url()).searchParams
  expect(Object.fromEntries(params)).toEqual({
    overview: 'us', layers: 'precip', states: '0', basemap: 'dark', size: '1',
  })
  await overview.click()
  await expect(page.getByText('US overview', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Layers', exact: true }).click()
  await expect(page.getByLabel('Background')).toHaveValue('dark')
  await expect(page.getByLabel('State borders')).not.toBeChecked()
  await expect(page.getByLabel('Label size')).toHaveValue('1')
})

for (const mode of ['enabled', 'blocked', 'script failure']) {
  test(`mobile vector labels load once with worker ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupStableApp(page)
    await stubRadarApis(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    if (mode === 'script failure') {
      await page.route('**/test-basemap-worker.js', route => route.fulfill({
        contentType: 'application/javascript',
        body: "importScripts('/missing-basemap-chunk.js')",
      }))
      await page.route('**/missing-basemap-chunk.js', route => route.fulfill({ status: 404 }))
      await page.addInitScript(() => {
        window.Worker = class extends Worker {
          constructor() {
            super('/test-basemap-worker.js')
            this.addEventListener('error', () => { document.documentElement.dataset.workerFailed = 'true' })
          }
        }
      })
    } else if (mode === 'blocked') {
      await page.addInitScript(() => {
        Object.defineProperty(window, 'Worker', { value: undefined })
      })
    } else {
      await page.addInitScript(() => {
        // Observe the actual reply, since local fallback also renders the labels.
        window.MessageChannel = class extends MessageChannel {
          constructor() {
            super()
            this.port1.addEventListener('message', ({ data }) => {
              if (Array.isArray(data) && data.some(row => row?.[4]?.name === 'Dublin')) {
                document.documentElement.dataset.workerDecodedPlace = 'Dublin'
              }
            })
          }
        }
      })
    }
    const workers: string[] = []
    page.on('worker', worker => workers.push(worker.url()))
    const requests = await stubVectorMap(page)
    await page.goto('/radar?lat=37.779&lon=-121.978&layers=precip&zoom=11')
    await waitForRadarToLoad(page)
    await expect.poll(() => page.locator('.radar-labels canvas').evaluateAll(canvases =>
      canvases.some(element => {
        const canvas = element as HTMLCanvasElement
        const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
        return pixels.some((v, i) => i % 4 === 3 && v > 150)
      })
    )).toBe(true)
    if (mode === 'script failure') {
      await expect(page.locator('html')).toHaveAttribute('data-worker-failed', 'true')
      expect(errors).toEqual([])
    } else if (mode === 'enabled') {
      expect(workers.length).toBeGreaterThan(0)
      await expect(page.locator('html')).toHaveAttribute('data-worker-decoded-place', 'Dublin')
    }
    expect(requests.length).toBeGreaterThan(0)
    expect(new Set(requests).size).toBe(requests.length)
  })
}

test('national radar supports measurement without inventing a local pin', async ({ page }) => {
  await setupStableApp(page)
  await stubRadarApis(page)
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await page.goto('/radar?overview=us&detail=0')
  await waitForRadarToLoad(page)
  await expect(page.getByText('US overview', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Layers', exact: true }).click()
  await page.getByRole('button', { name: 'Measure distance' }).click()
  await page.getByRole('button', { name: 'Use map center' }).click()
  await page.locator('[aria-label="Radar map"]').click({ position: { x: 400, y: 340 } })
  await expect(page.getByRole('status').filter({ hasText: /[0-9] (mi|km)/ })).toBeVisible()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  expect(requests.some(url => url.includes('/api/radar/nowcast') || url.includes('geojson=1&point='))).toBe(false)
  await expect(page).not.toHaveURL(/[?&](lat|lon|location)=/)
})

// Local benchmark. Never rely on changing public data in CI.
const sampleFile = process.env.RADAR_SAMPLE_FILE
const scenes = [
  { city: 'Seattle', lat: 47.6062, lon: -122.3321, zoom: 9.75, mobileTiles: 4 },
  { city: 'San Ramon', lat: 37.779, lon: -121.978, zoom: 10.75, mobileTiles: 2 },
]
test.describe('Recorded radar map', () => {
  test.skip(!sampleFile, 'Requires an offline sample file')
  for (const scene of scenes) {
    for (const width of [960, 390]) {
      test(scene.city + ' at ' + width, async ({ page }, testInfo) => {
        const { samples } = JSON.parse(readFileSync(sampleFile!, 'utf8')) as { samples: Record<string, string> }
        await page.setViewportSize({ width, height: width === 390 ? 844 : 650 })
        await setupStableApp(page)
        await stubRadarApis(page)
        await page.route('**/api/radar/nowcast**', route => route.fulfill({ json: {} }))
        await page.emulateMedia({ reducedMotion: 'reduce' })
        const errors: string[] = []
        const requested = new Set<string>()
        let countyRequests = 0
        page.on('request', request => { if (request.url().includes('/maps/counties-2025/')) countyRequests++ })
        let mapRequests = 0
        page.on('pageerror', error => errors.push(error.message))
        await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
          json: { tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'] },
        }))
        await page.route('https://tiles.openfreemap.org/planet/test/**', route => {
          const id = new URL(route.request().url()).pathname.split('/').slice(-3).join('-')
          const tile = samples['map-' + id]
          mapRequests++
          requested.add(id)
          if (!tile) {
            errors.push('Missing ' + id)
            return route.abort()
          }
          return route.fulfill({ body: Buffer.from(tile, 'base64'), contentType: 'application/x-protobuf' })
        })
        await page.route('**/api/radar/tile/**', route => {
          const id = new URL(route.request().url()).pathname.split('/').slice(-5, -2).join('-')
          const tile = samples['radar-' + id + '.png']
          if (!tile) {
            errors.push('Missing precipitation ' + id)
            return route.abort()
          }
          return route.fulfill({ body: Buffer.from(tile, 'base64'), contentType: 'image/png' })
        })
        const { lat, lon, city, zoom } = scene
        const start = Date.now()
        await page.goto('/radar?lat=' + lat + '&lon=' + lon + '&label=' + encodeURIComponent(city) + '&zoom=' + zoom + '&layers=precip&frame=4')
        await waitForRadarToLoad(page)
        expect(errors).toEqual([])
        await expect(page.locator('.radar-labels canvas')).toBeVisible()
        await expect(page.locator('.radar-counties canvas')).toBeVisible()
        await expect(page.locator('.radar-precip-layer canvas')).toBeVisible()
        // Visible canvases can precede the last batch of tiles. The viewport
        // may also need extra edge tiles while layout settles.
        const waitForExtent = async (): Promise<void> => {
          await expect.poll(() => requested.size).toBeGreaterThanOrEqual(width === 960 ? 8 : scene.mobileTiles)
          await expect.poll(() => countyRequests).toBeGreaterThan(0)
        }
        await waitForExtent()
        const elapsed = Date.now() - start
        let initialCount = 0
        let initialUnique = 0
        // Attribute late requests to the old document until the reload commits.
        const onNavigation = (frame: Frame): void => {
          if (frame !== page.mainFrame()) return
          page.off('framenavigated', onNavigation)
          initialCount = mapRequests
          initialUnique = requested.size
          mapRequests = 0
          requested.clear()
          countyRequests = 0
        }
        page.on('framenavigated', onNavigation)
        const reloadStart = Date.now()
        await page.reload()
        expect(initialCount).toBeGreaterThan(0)
        expect(initialCount).toEqual(initialUnique)
        await waitForRadarToLoad(page)
        await expect(page.locator('.radar-labels canvas')).toBeVisible()
        await expect(page.locator('.radar-counties canvas')).toBeVisible()
        await expect(page.locator('.radar-precip-layer canvas')).toBeVisible()
        await waitForExtent()
        const reloadMs = Date.now() - reloadStart
        await page.screenshot({ path: testInfo.outputPath('map.png') })
        const before = mapRequests + countyRequests
        await page.getByRole('button', { name: 'Play', exact: true }).click()
        const timeline = page.getByRole('slider', { name: /Radar timeline/i })
        await expect.poll(async () => Number(await timeline.inputValue()), { timeout: 9000 }).toBeGreaterThanOrEqual(7)
        await page.getByRole('button', { name: 'Pause', exact: true }).click()
        console.log({ city, width, elapsed, reloadMs, initialCount, uniqueTiles: requested.size, mapRequests, countyRequests, playback: mapRequests + countyRequests - before, errors })
        expect(mapRequests).toEqual(requested.size)
        expect(mapRequests + countyRequests - before).toBe(0)
        expect(errors).toEqual([])
      })
    }
  }
})

test('mobile keeps the raster fallback and guide available when vector geography fails', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setupStableApp(page)
  await stubRadarApis(page)
  await page.route('https://tiles.openfreemap.org/planet', route => route.abort())
  await page.goto('/radar?lat=40.7128&lon=-74.006&label=New%20York')
  await waitForRadarToLoad(page)
  const map = page.getByLabel('Radar map', { exact: true })
  await expect(map.locator('.radar-basemap-layer canvas')).toBeVisible()
  await expect(map.locator('.radar-precip-layer canvas')).toBeVisible()
  const guide = page.getByTestId('radar-seo-content')
  await expect(guide).not.toBeInViewport()
  await guide.scrollIntoViewIfNeeded()
  await expect(guide).toBeInViewport()
})
