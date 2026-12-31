import { hrrrTileIntersectsCoverage } from '../../lib/radar/hrrr/coverage'
import { RADAR_MAP } from '../../lib/radar/radar-geography'
import { test, expect } from './fixtures'
import { setupStableApp, stubRadarApis } from '../fixtures/utils'

test.describe('Globe radar prototype', () => {
  test.skip(process.env.NEXT_PUBLIC_RADAR_GLOBE !== 'true', 'Run against a globe-enabled build')
  test.beforeEach(async ({ page }) => {
    await setupStableApp(page)
    await stubRadarApis(page, { forecast: true })
    await page.route(/^https:\/\/(?:[a-d]\.basemaps\.cartocdn\.com|tile\.openstreetmap\.org)\//, route => route.fulfill({
      path: 'public/favicon-48x48.png', headers: { 'access-control-allow-origin': '*' },
    }))
    await page.route('**/api/weather/alerts**', route => route.fulfill({ json: {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[[-75, 40], [-73, 40], [-73, 42], [-75, 42], [-75, 40]]] },
        properties: {
          event: 'Severe Thunderstorm Warning', id: 'alert-1', severity: 'Severe',
          effective: '2024-06-19T18:00:00Z', expires: '2024-06-21T00:00:00Z',
        },
      }],
    } }))
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  test('zooms between the globe and a local alert while keeping frame and layer controls', async ({ page }) => {
    await page.clock.setFixedTime((1718841600 + 60) * 1000)
    const tiles: string[] = []
    page.on('request', request => {
      if (request.url().includes('/api/radar/tile/')) tiles.push(request.url())
    })
    await page.goto('/radar?lat=40.75&lon=-74&zoom=2&coverage=1&frame=5')
    const canvas = page.locator('[data-radar-container] .maplibregl-canvas')
    const zoomIn = page.getByRole('group', { name: 'Radar map view' }).getByRole('button', { name: 'Zoom in' })
    await expect(zoomIn).toBeEnabled({ timeout: 20000 })
    await expect(canvas).toBeVisible()
    await expect.poll(() => tiles.some(url => url.includes('/coverage/0/'))).toBe(true)
    await expect.poll(() => tiles.some(url => url.includes('/radar/1718837400/'))).toBe(true)

    await expect(async () => {
      await canvas.click()
      await expect(page.getByRole('heading', { name: 'Severe Thunderstorm Warning' })).toBeVisible({ timeout: 500 })
    }).toPass({ timeout: 10000 })
    await page.getByRole('button', { name: 'Close details' }).click()
    await page.getByRole('button', { name: 'Outlook', exact: true }).click()
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('7')
    await expect.poll(() => tiles.some(url => url.includes('/radar/1718838600/'))).toBe(true)
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('13')
    await expect.poll(() => tiles.some(url => url.includes('/iem/hrrr'))).toBe(true)
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('7')
    await page.getByRole('button', { name: 'Classic map' }).click()
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
    await expect(canvas).toHaveCount(0)
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).toHaveValue('7')
    await expect(page.getByRole('button', { name: 'Outlook', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'World', exact: true }).click()
    await expect(zoomIn).toBeEnabled()
    await page.getByRole('button', { name: 'Return to selected location' }).click()
    await expect(canvas).toHaveCount(0)
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('zoom'))).toBeGreaterThan(4)
  })

  test('limits forecast requests to overlapping tiles on both maps and restores global observations', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.clock.setFixedTime((1718841600 + 60) * 1000)
    const forecasts: string[] = []
    const outside: string[] = []
    let globalObservation = false
    page.on('request', request => {
      const path = new URL(request.url()).pathname
      const forecast = path.match(/\/tile\/iem\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.png$/)
      if (forecast) {
        forecasts.push(request.resourceType())
        if (!hrrrTileIntersectsCoverage(+forecast[1], +forecast[2], +forecast[3])) outside.push(path)
      }
      const observed = path.match(/\/radar\/1718838600\/\d+\/(\d+)\/(\d+)\/(\d+)\//)
      if (observed && !hrrrTileIntersectsCoverage(+observed[1], +observed[2], +observed[3])) globalObservation = true
    })
    await page.goto('/radar?lat=40.75&lon=-74&zoom=3&frame=5')
    const controls = page.getByRole('group', { name: 'Radar map view' })
    await expect(controls.getByRole('button', { name: 'Zoom in' })).toBeEnabled({ timeout: 20000 })
    const timeline = page.getByRole('slider', { name: 'Radar timeline' })
    await timeline.fill('13')
    await expect.poll(() => forecasts).toContain('fetch')
    await timeline.fill('7')
    await expect.poll(() => globalObservation).toBe(true)
    await page.getByRole('button', { name: 'Classic map' }).click()
    forecasts.length = 0
    await timeline.fill('14')
    await expect.poll(() => forecasts).toContain('image')
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
    expect(outside).toEqual([])
  })

  test('resets the US overview without selecting the manifest placeholder on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/radar?overview=us&zoom=2')
    await expect(page.getByRole('button', { name: 'Return to selected location' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Reset US view' }).click({ timeout: 10000 })
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
    await expect(page.locator('.maplibregl-canvas')).toHaveCount(0)
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('zoom'))).toBeGreaterThan(2)
    expect(Number(new URL(page.url()).searchParams.get('zoom'))).toBeLessThan(4)
  })

  test('restores classic radar when a new precipitation frame returns missing tiles', async ({ page }) => {
    await page.clock.setFixedTime((1718841600 + 60) * 1000)
    await page.goto('/radar?lat=40.75&lon=-74&zoom=2&frame=5')
    const controls = page.getByRole('group', { name: 'Radar map view' })
    await expect(controls.getByRole('button', { name: 'Zoom in' })).toBeEnabled({ timeout: 20000 })
    await page.route('**/api/radar/tile/**/radar/1718838600/**', route => route.fulfill({ status: 404 }))
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('7')
    await expect(page.getByRole('button', { name: 'Retry globe' })).toBeVisible()
    await expect(page.locator('.ol-viewport')).toBeVisible()
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).toHaveValue('7')
  })

  test('opens the desktop US overview with full curvature and respects a shared close-up', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/radar?overview=us')
    const canvas = page.locator('.maplibregl-canvas')
    await expect(canvas).toBeVisible()
    await expect.poll(async () => (await canvas.boundingBox())?.height).toBe(900)
    await expect.poll(() => new URL(page.url()).searchParams.get('zoom')).toBe('4')
    await page.getByRole('button', { name: 'Classic map' }).click()
    await expect(canvas).toHaveCount(0)
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()

    await page.goto('/radar?overview=us&zoom=6')
    await expect(page.getByRole('button', { name: 'World', exact: true })).toBeVisible()
    await expect(canvas).toHaveCount(0)
    expect(new URL(page.url()).searchParams.get('zoom')).toBe('6')
  })

  test('returns focus to Layers when changing backgrounds leaves the globe', async ({ page }) => {
    await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
      json: { tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'] },
    }))
    await page.route('https://tiles.openfreemap.org/planet/test/**', route => route.fulfill({ body: Buffer.alloc(0) }))
    await page.goto('/radar?overview=us&zoom=3')
    await expect(page.getByRole('button', { name: 'Classic map' })).toBeVisible()
    const layers = page.getByRole('button', { name: 'Layers', exact: true })
    await layers.click()
    await page.getByLabel('Background').selectOption('dark')
    await expect(page.locator('.maplibregl-canvas')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(layers).toBeFocused()
  })

  for (const tileStatus of [200, 404, 500]) {
    test(`keeps the globe open when late geography tiles return ${tileStatus}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.clock.install()
      const index = Promise.withResolvers<void>()
      await page.route('https://tiles.openfreemap.org/planet', async route => {
        await index.promise
        await route.fulfill({ json: { tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'] } })
      })
      await page.route('https://tiles.openfreemap.org/planet/test/**', route => route.fulfill({
        status: tileStatus, body: Buffer.alloc(0), contentType: 'application/x-protobuf',
      }))
      await page.goto('/radar?overview=us&zoom=3&frame=5')
      const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true })
      await expect(zoomIn).toBeEnabled({ timeout: 20000 })
      const tile = page.waitForResponse('https://tiles.openfreemap.org/planet/test/**')
      index.resolve()
      expect((await tile).status()).toBe(tileStatus)
      const attribution = page.getByRole('link', { name: 'OpenFreeMap', exact: true })
      if (tileStatus === 200) {
        await expect(attribution).toBeVisible()
        await page.clock.fastForward(13000)
        await expect(attribution).toBeVisible()
      } else {
        await expect(attribution).toHaveCount(0)
      }
      await expect(zoomIn).toBeEnabled()
      await expect(page.getByRole('slider', { name: 'Radar timeline' })).toHaveValue('5')
      if (tileStatus === 200) {
        await page.getByRole('button', { name: 'Controls', exact: true }).click()
        const background = page.getByLabel('Background')
        await background.selectOption('dark')
        await expect(page.locator('.maplibregl-canvas')).toHaveCount(0)
        await expect(background).toBeEnabled()
        await background.selectOption('light')
        await expect(page.locator('.maplibregl-canvas')).toBeVisible()
      }
    })
  }

  test('keeps playback, rain scale and forecast state in the expanded view without vector data', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await page.route('https://tiles.openfreemap.org/planet', route => route.abort())
    await page.goto('/radar?overview=us&zoom=3&frame=5')
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Expand radar view' }).click()
    await expect(page.getByTestId('radar-top-bar')).toBeHidden()
    await expect(page.getByRole('link', { name: 'OpenFreeMap' })).toHaveCount(0)
    await page.getByText('Rain', { exact: true }).click()
    await expect(page.getByText('Rain intensity')).toBeVisible()
    await page.getByText('Rain', { exact: true }).click()
    const timeline = page.getByRole('slider', { name: 'Radar timeline' })
    await timeline.fill('13')
    await expect(page.getByTestId('radar-frame-status')).toContainText('Forecast')
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Classic map' })).toBeVisible()
    await expect(timeline).toHaveValue('13')
  })

  test('shows the globe at zoom 4 and returns to the flat map at zoom 5', async ({ page }) => {
    await page.goto('/radar?lat=40.75&lon=-74&zoom=5')
    const canvas = page.locator('.maplibregl-canvas')
    await expect(page.getByRole('button', { name: 'World', exact: true })).toBeVisible()
    const controls = page.getByRole('group', { name: 'Radar map view' })
    const zoomOut = controls.getByRole('button', { name: 'Zoom out' })
    // Measure after ResizeObserver has confirmed the header height.
    await expect(controls).toHaveCSS('--radar-header', /^\d+px$/)
    const position = await zoomOut.boundingBox()
    await zoomOut.click()
    await expect(canvas).toBeVisible()
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('zoom'))).toBeCloseTo(4)
    await expect(zoomOut).toBeEnabled()
    expect(await zoomOut.boundingBox()).toEqual(position)
    await controls.getByRole('button', { name: 'Zoom in' }).click()
    await expect(canvas).toHaveCount(0)
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('zoom'))).toBeCloseTo(5)
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
  })

  test('keeps the pin under a native zoom gesture through the mobile handoff', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/radar?lat=37.548&lon=-121.988&label=Fremont&zoom=2.25&frame=5')
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeEnabled()
    const globe = page.locator('.maplibregl-canvas')
    await expect(globe).toBeVisible()

    // Sample the middle of the pin in screen coordinates across both renderers.
    const pinColor = Buffer.from(RADAR_MAP.pin.slice(1), 'hex')
    const pinColorDifference = async () => {
      const png = await page.screenshot({ clip: { x: 194, y: 421, width: 2, height: 2 }, scale: 'css' })
      const rgb = await page.evaluate(async data => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        const context = document.createElement('canvas').getContext('2d')!
        context.drawImage(image, 0, 0)
        return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3))
      }, png.toString('base64'))
      return Math.max(...rgb.map((channel, i) => Math.abs(channel - pinColor[i])))
    }
    await expect.poll(pinColorDifference).toBeLessThan(10)
    // Cross the boundary with native gestures, without using the zoom buttons.
    for (const zoom of [3.25, 4.25, 5.25]) {
      await page.mouse.dblclick(195, 422)
      await expect.poll(() => Number(new URL(page.url()).searchParams.get('zoom'))).toBeCloseTo(zoom)
      if (zoom < 5) await expect(globe).toBeVisible()
      else await expect(globe).toHaveCount(0)
      await expect.poll(pinColorDifference).toBeLessThan(10)
    }
  })

  test('keeps input on the visible map while the globe waits for county tiles', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const tiles = Promise.withResolvers<void>()
    await page.route('**/maps/counties-2025/overview-*.pbf', async route => {
      await tiles.promise
      await route.continue()
    })
    await page.goto('/radar?lat=37.548&lon=-121.988&label=Fremont&zoom=4&frame=5')
    const local = page.locator('[aria-label="Radar map"]')
    const longitude = () => Number(new URL(page.url()).searchParams.get('center')?.split(',')[1])
    const canvas = page.locator('.maplibregl-canvas')
    try {
      await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeEnabled({ timeout: 20000 })
      const target = await canvas.evaluate(element => {
        const { left, top, width, height } = element.getBoundingClientRect()
        const hit = document.elementFromPoint(left + width / 2, top + height / 2)
        return { local: !!hit?.closest('.ol-viewport'), globeInert: !!element.closest('[inert]') }
      })
      expect(target).toEqual({ local: true, globeInert: true })
      await local.focus()
      await expect(local).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await expect.poll(longitude).toBeGreaterThan(-121)
    } finally {
      tiles.resolve()
    }
    await expect(local).toHaveAttribute('inert', '')
    await expect.poll(() => canvas.evaluate(element => !!element.closest('[inert]'))).toBe(false)
    // A globe that opened on the old center would undo the pan on the next zoom.
    const panned = longitude()
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('zoom'))).toBeCloseTo(5)
    expect(longitude()).toBeCloseTo(panned, 2)
  })

  test('keeps the county preference and map controls across the mobile handoff', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const requests: string[] = []
    page.on('request', request => {
      if (request.url().includes('/maps/counties-2025/')) requests.push(request.url())
    })
    await page.goto('/radar?lat=37.548&lon=-121.988&label=Fremont&zoom=4&counties=0&frame=5')
    const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true })
    await expect(zoomIn).toBeEnabled()
    const position = await zoomIn.boundingBox()
    expect(requests).toEqual([])
    await page.getByRole('button', { name: 'Controls', exact: true }).click()
    await page.getByRole('checkbox', { name: /US county lines/ }).check()
    await page.keyboard.press('Escape')
    await expect.poll(() => requests.some(url => url.endsWith('/overview-0-1.pbf'))).toBe(true)
    await zoomIn.click()
    await expect(page.locator('.radar-county-overview canvas')).toBeVisible()
    await expect(page.locator('.maplibregl-canvas')).toHaveCount(0)
    expect(await zoomIn.boundingBox()).toEqual(position)
    expect(requests.every(url => url.includes('overview-'))).toBe(true)
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).toHaveValue('5')
  })

  test('keeps the classic map within tile coverage after panning toward either pole', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/radar?lat=0&lon=-74&zoom=2')
    await expect(page.getByRole('group', { name: 'Radar map view' }).getByRole('button', { name: 'Zoom in' })).toBeEnabled()
    await page.getByRole('button', { name: 'Classic map' }).click()
    const latitude = () => Number(new URL(page.url()).searchParams.get('center')?.split(',')[0])
    for (const direction of [1, -1]) {
      for (let drag = 0; drag < 3; drag++) {
        await page.mouse.move(190, 400 - direction * 220)
        await page.mouse.down()
        await page.mouse.move(190, 400 + direction * 220, { steps: 16 })
        await page.mouse.up()
      }
      // At zoom 2 the map is 1024px tall. The entire phone viewport
      // must fit within the flat map, including the space under the controls.
      await expect.poll(() => direction * latitude()).toBeGreaterThan(5)
      await expect.poll(() => Math.abs(latitude())).toBeLessThan(60)
    }
  })

  test('does not buffer a healthy radar frame behind stalled geography', async ({ page }) => {
    const release = Promise.withResolvers<void>()
    await page.route('https://tiles.openfreemap.org/planet', route => route.fulfill({
      json: { tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'] },
    }))
    await page.route('https://tiles.openfreemap.org/planet/test/**', async route => {
      await release.promise
      await route.abort()
    })
    try {
      const tile = page.waitForRequest('https://tiles.openfreemap.org/planet/test/**')
      await page.goto('/radar?overview=us&zoom=3')
      await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeEnabled()
      await tile
      const radar = page.waitForResponse('**/api/radar/tile/v2/radar/1718837400/**')
      await page.getByRole('slider', { name: 'Radar timeline' }).fill('5')
      expect((await radar).ok()).toBe(true)
      await expect(page.getByTestId('radar-frame-status')).not.toContainText(/Buffering|Loading/)
      await expect(page.locator('.maplibregl-canvas')).toBeVisible()
    } finally {
      release.resolve()
    }
  })
  for (const failure of ['transient', 'persistent', 'widespread'] as const) {
    test(`handles ${failure} tile failures on the globe`, async ({ page }) => {
      await page.goto('/radar?lat=40.75&lon=-74&zoom=2')
      const zoomIn = page.getByRole('group', { name: 'Radar map view' }).getByRole('button', { name: 'Zoom in' })
      await expect(zoomIn).toBeEnabled()
      const timeline = page.getByRole('slider', { name: 'Radar timeline' })
      let firstTile = ''
      let attempts = 0
      await page.route('**/api/radar/tile/v2/radar/1718837400/**', route => {
        const request = route.request()
        if (request.resourceType() !== 'fetch') return route.fallback()
        firstTile ||= request.url()
        if (request.url() === firstTile) attempts++
        if (failure === 'widespread' || (request.url() === firstTile && (failure === 'persistent' || attempts === 1))) {
          return route.fulfill({ status: 502 })
        }
        return route.fallback()
      })
      await timeline.fill('5')
      await expect.poll(() => attempts).toBe(2)
      if (failure === 'widespread') {
        await expect(page.getByRole('button', { name: 'Retry globe' })).toBeVisible()
        await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
        await expect(timeline).toHaveValue('5')
        return
      }
      const status = page.getByTestId('radar-tile-status')
      if (failure === 'persistent') await expect(status).toContainText('unavailable')
      else await expect(status).toBeHidden()
      await expect(zoomIn).toBeEnabled()
      await timeline.fill('7')
      await expect(status).toBeHidden()
      await expect(zoomIn).toBeEnabled()
    })
  }

  test('falls back to a usable classic map without WebGL', async ({ page }) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
        return args[0] === 'webgl2' ? null : getContext.apply(this, args)
      } as typeof getContext
    })
    await page.goto('/radar?lat=40.75&lon=-74&zoom=2&frame=3')
    await expect(page.getByText('Globe unavailable. Showing the classic map.')).toBeVisible()
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).toHaveValue('3')
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).not.toHaveValue('3')
  })

  test('restores classic radar after context loss during mobile playback', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/radar?lat=40.75&lon=-74&zoom=2')
    await expect(page.getByRole('group', { name: 'Radar map view' }).getByRole('button', { name: 'Zoom in' })).toBeEnabled({ timeout: 20000 })
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await page.locator('.maplibregl-canvas').evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    })
    await expect(page.getByRole('button', { name: 'Retry globe' })).toBeVisible()
    await expect(page.locator('.ol-viewport .radar-precip-layer')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  })
})
