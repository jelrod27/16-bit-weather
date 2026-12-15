import { test, expect } from './fixtures'
import { setupStableApp, stubRadarApis } from '../fixtures/utils'

const frame = 1718841600000
const observed = frame - 5 * 60_000

test('keeps inspected warnings across valid frames and closes them before issuance', async ({ page }) => {
  await setupStableApp(page)
  await stubRadarApis(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/weather/alerts**', route => route.fulfill({
    json: { type: 'FeatureCollection', features: [{
      type: 'Feature',
      properties: {
        id: 'test-warning', event: 'Test warning', severity: 'Severe',
        effective: new Date(frame - 15 * 60_000).toISOString(),
        expires: new Date(Date.now() + 3600_000).toISOString(),
      },
      geometry: { type: 'Polygon', coordinates: [[[-123, 37], [-121, 37], [-121, 39], [-123, 39], [-123, 37]]] },
    }] },
  }))
  await page.goto('/radar?lat=37.78&lon=-121.98&zoom=10&layers=precip,alerts&detail=0&frame=12')
  const inspector = page.getByRole('heading', { name: 'Test warning' })
  await expect(async () => {
    await page.locator('[aria-label="Radar map"]').click()
    await expect(inspector).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 10000 })
  const timeline = page.getByRole('slider', { name: 'Radar timeline' })
  await timeline.fill('11')
  await expect(page).toHaveURL(/frame=11/)
  await expect(inspector).toBeVisible()
  await timeline.fill('10')
  await expect(inspector).toHaveCount(0)
})

test('fetches only enabled observations at or before the radar time and hides them across gaps', async ({ page }) => {
  await setupStableApp(page)
  await stubRadarApis(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const catalog: string[] = []
  const requests: URL[] = []
  await page.route('**/api/radar/observations**', route => {
    const kind = new URL(route.request().url()).searchParams.get('kind')!
    catalog.push(kind)
    return route.fulfill({ json: [{ name: kind, title: kind, times: [observed, frame + 60000] }] })
  })
  await page.route('https://nowcoast.noaa.gov/**', route => {
    requests.push(new URL(route.request().url()))
    return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64') })
  })
  await page.goto('/radar?lat=37.78&lon=-121.98&zoom=9&layers=precip&detail=0&frame=12')
  await page.getByRole('button', { name: 'Layers', exact: true }).click()
  expect(catalog).toEqual([])
  await page.getByRole('checkbox', { name: 'GOES infrared' }).check()
  await expect.poll(() => requests.some(url => url.searchParams.get('LAYERS') === 'satellite')).toBe(true)
  expect(catalog).toEqual(['satellite'])
  await page.getByRole('checkbox', { name: 'Lightning density' }).check()
  await expect.poll(() => requests.some(url => url.searchParams.get('LAYERS') === 'lightning')).toBe(true)
  expect(requests.every(url => url.searchParams.get('TIME') === new Date(observed).toISOString())).toBe(true)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('slider', { name: 'Radar timeline' }).fill('5')
  await expect(page.getByRole('status').filter({ hasText: 'Missing or delayed scan' })).toBeVisible()
  await expect(page.locator('.radar-satellite, .radar-lightning')).toHaveCount(0)
  await expect(page.locator('.radar-precip-layer')).toBeVisible()
})

for (const width of [390, 1200]) {
  test('limits precipitation requests during street zoom at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    await setupStableApp(page)
    await stubRadarApis(page)
    const native: number[] = []
    page.on('request', request => {
      const match = request.url().match(/\/512\/(\d+)\//)
      if (match) native.push(Number(match[1]))
    })
    await page.goto('/radar?lat=37.779&lon=-121.978&zoom=16&layers=precip&frame=3&detail=0')
    await expect(page.locator('.radar-precip-layer canvas')).toBeVisible()
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('7')
    await expect.poll(() => native.length).toBeGreaterThan(1)
    expect(Math.max(...native)).toBeLessThanOrEqual(7)
    await expect(page).toHaveURL(/zoom=16/)
    const heap = await page.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize)
    console.log({ width, tileRequests: native.length, heap })
  })
}

test('keeps the selected place and restores valid WPC days after an outage', async ({ page }) => {
  await setupStableApp(page)
  await page.setViewportSize({ width: 390, height: 844 })
  const start = Date.now()
  await page.route('**/api/weather/rainfall-outlook**', route => {
    const day = Number(new URL(route.request().url()).searchParams.get('day'))
    if (day === 2) return route.fulfill({ status: 502, json: { error: 'Missing' } })
    return route.fulfill({ json: { day, issued: start, start, end: start + day * 86400000,
      features: day === 3 ? [] : [{ type: 'Feature', properties: { dn: 2 },
        geometry: { type: 'Polygon', coordinates: [[[-100, 34], [-95, 34], [-95, 38], [-100, 38], [-100, 34]]] } }] } })
  })
  await page.goto('/severe?lat=35.47&lon=-97.52&label=Oklahoma+City#rainfall')
  const panel = page.locator('#rainfall')
  await expect(panel.getByText(/Oklahoma City · Slight/)).toBeVisible()
  await panel.getByRole('button', { name: 'Day 2' }).click()
  await expect(panel.getByText(/Outlook unavailable/)).toBeVisible()
  for (const day of [3, 4, 5, 1]) {
    await panel.getByRole('button', { name: 'Day ' + day }).press('Enter')
    const message = day === 3 ? /Oklahoma City · No excessive rainfall areas outlined/ : /Oklahoma City · Slight/
    await expect(panel.getByText(message)).toBeVisible()
  }
  await expect(panel.getByRole('link', { name: 'Active NWS warnings' })).toBeVisible()
})
