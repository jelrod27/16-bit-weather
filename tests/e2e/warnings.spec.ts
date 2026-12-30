import { test, expect } from './fixtures'
import { dismissWarningTakeoverIfPresent, stubHomeHubApis, stubWeatherApis } from '../fixtures/utils'

const transparentPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

const expires = new Date(Date.now() + 3600_000).toISOString()
const sent = new Date().toISOString()

const covering = {
  id: 'cover-nyc',
  event: 'Tornado Warning',
  severity: 'Extreme',
  headline: 'Tornado Warning for New York',
  areaDesc: 'New York County',
  ugc: ['NYC061'],
  urgency: 'Immediate',
  expires,
  sent,
  effective: sent,
  ends: expires,
  description: 'A tornado is on the ground.',
  instruction: 'Take shelter now.',
  certainty: 'Observed',
  response: 'Shelter',
  sender: 'NWS',
  hazard: { maxHail: null, maxWind: null, source: null, damageThreat: null },
  geometry: {
    type: 'Polygon',
    coordinates: [[[-74.2, 40.6], [-73.8, 40.6], [-73.8, 40.9], [-74.2, 40.9], [-74.2, 40.6]]],
  },
}

const nearbyCell = {
  ...covering,
  id: 'near-nyc',
  event: 'Severe Thunderstorm Warning',
  severity: 'Severe',
  headline: 'Severe Thunderstorm Warning north of the pin',
  areaDesc: 'Westchester County',
  geometry: {
    type: 'Polygon',
    coordinates: [[[-74.2, 41.0], [-73.8, 41.0], [-73.8, 41.3], [-74.2, 41.3], [-74.2, 41.0]]],
  },
}

const elsewhereCell = {
  ...covering,
  id: 'far-dallas',
  event: 'Flash Flood Warning',
  severity: 'Severe',
  headline: 'Flash Flood Warning for Dallas',
  areaDesc: 'Dallas County' + '; neighboring county'.repeat(20),
  geometry: {
    type: 'Polygon',
    coordinates: [[[-97.0, 32.6], [-96.6, 32.6], [-96.6, 32.9], [-97.0, 32.9], [-97.0, 32.6]]],
  },
}

test.beforeEach(async ({ page }) => {
  await stubWeatherApis(page)
  await stubHomeHubApis(page)

  await page.route('**/api/weather/geocoding**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ name: 'New York', lat: 40.7128, lon: -74.006, country: 'US', state: 'NY' }]),
    }),
  )

  await page.route('**/api/weather/alerts**', async (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('detail') === '1' || url.searchParams.get('harm') === '1') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          alerts: [elsewhereCell, nearbyCell, covering],
          wis: {
            score: 72,
            level: 'red',
            label: 'Severe',
            activeWarnings: 3,
            activeWatches: 0,
            activeAdvisories: 0,
            totalAlerts: 3,
            nwsWarnings: 3,
            nwsWatches: 0,
            nwsAdvisories: 0,
          },
          total: 3,
        }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ type: 'FeatureCollection', features: [] }),
    })
  })

  await page.route('**/api/weather/storm-reports**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reports: [], total: 0, days: 2 }),
    }),
  )

  await page.route('**/api/storm-reports**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reports: [] }),
    }),
  )

  await page.route('**/basemaps.cartocdn.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: transparentPng }),
  )

  await page.route('**/api/weather/iowa-nexrad**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: transparentPng }),
  )

  await page.goto('/warnings', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-testid^="warning-lane-"]').getByText('Tornado Warning', { exact: true }).first()).toBeVisible()
})

test('warning center exposes a pin setter and local lanes', async ({ page }) => {
  const main = page.getByRole('main')
  await expect(page.getByRole('heading', { name: /Warning center/i }).first()).toBeVisible({
    timeout: 30000,
  })
  await expect(main.getByTestId('warning-pin-search')).toBeVisible()
  await expect(main.getByTestId('warning-event-filter')).toBeVisible()
  await expect(main.getByTestId('warning-state-filter')).toBeVisible()
  await expect(main.getByTestId('warning-lane-on-you')).toBeVisible({ timeout: 20000 })
  await expect(main.getByTestId('warning-lane-nearby')).toBeVisible()
  await expect(main.getByTestId('warning-lane-elsewhere-in-the-us')).toBeVisible()
})

test('labels retained national warnings and keeps them readable in shadow mode', async ({ page }) => {
  await page.route('**/api/weather/alerts**', route => route.fulfill({
    json: { alerts: [covering], freshness: 'retained', activityMode: 'shadow' },
  }))
  await page.getByRole('main').getByRole('button', { name: 'Refresh now' }).click()
  await expect(page.getByText(/National updates are delayed/)).toBeVisible()
  await expect(page.getByTestId('warning-lane-nearby')).toContainText('Nearby alert coverage is delayed.')
  await expect(page.getByTestId('warning-lane-elsewhere-in-the-us')).toContainText('Tornado Warning')
})

test('long affected areas keep the legend and map inside phone screens', async ({ page }) => {
  const map = page.getByRole('application', { name: 'NWS alerts map' })
  const legend = page.getByText(/Polygons: NWS warnings/)
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    if (width < 768) {
      const event = await page.getByTestId('warning-event-filter').boundingBox()
      const state = await page.getByTestId('warning-state-filter').boundingBox()
      const search = await page.getByLabel('Filter by event, area, or headline').boundingBox()
      const refresh = await page.getByRole('button', { name: 'Refresh now' }).boundingBox()
      expect(event!.y).toBe(state!.y)
      expect(search!.y).toBe(refresh!.y)
      expect(search!.x).toBe(event!.x)
      expect(refresh!.x).toBe(state!.x)
    }
    const warning = page.getByTestId('warning-lane-elsewhere-in-the-us').getByRole('button', { name: /Flash Flood Warning/ })
    await expect(warning.getByText('+19 more')).toBeVisible()
    await expect(warning.getByText(/Expires/)).toBeVisible()
    expect(await warning.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    for (const item of [legend, map, page.getByRole('button', { name: 'Reset overview' })]) {
      await expect(item).toBeVisible()
      const bounds = await item.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
    }
  }
})

test('setting a pin ranks covering warnings on you and close cells nearby', async ({ page }) => {
  const main = page.getByRole('main')
  const input = main.getByTestId('warning-pin-input')
  await expect(input).toBeVisible({ timeout: 30000 })
  await input.fill('New York, NY')
  await expect(input).toHaveValue('New York, NY')
  const setPin = main.getByRole('button', { name: /Set pin/i })
  await expect(setPin).toBeEnabled()
  await setPin.click()

  await dismissWarningTakeoverIfPresent(page)

  await expect(main.getByTestId('warning-pin-status')).toContainText(/^Viewing warnings for: New York, NY/i, {
    timeout: 15000,
  })
  await expect(main.getByTestId('warning-lane-on-you').getByText('Tornado Warning', { exact: true })).toBeVisible()
  await expect(main.getByTestId('warning-lane-nearby').getByText('Severe Thunderstorm Warning')).toBeVisible()
  await expect(main.getByTestId('warning-lane-elsewhere-in-the-us').getByText('Flash Flood Warning')).toBeVisible()
})

test('keeps a polygon popup open when selecting its warning and clears it on an empty click', async ({ page }) => {
  await page.route('**/api/weather/alerts?detail=1', route => route.fulfill({
    json: { alerts: [{
      ...elsewhereCell,
      headline: 'Map popup test',
      geometry: { type: 'Polygon', coordinates: [[[-102, 37], [-95, 37], [-95, 42], [-102, 42], [-102, 37]]] },
    }] },
  }))
  await page.reload()
  const map = page.getByRole('application', { name: 'NWS alerts map' })
  await expect.poll(async () => {
    await map.hover({ position: { x: 60, y: 20 } })
    await map.hover()
    return map.evaluate(element => element.style.cursor)
  }).toBe('pointer')
  await map.click()
  await expect(page.getByRole('link', { name: 'Open radar for this polygon' })).toBeVisible()
  await expect(page.getByText('Map popup test')).toBeVisible()
  await map.click({ position: { x: 60, y: 20 } })
  await expect(page.getByText('Map popup test')).toHaveCount(0)
})

test('selected warning opens radar with its geometry and preserves the desk return', async ({ page }) => {
  await page.goto('/warnings?state=NY&event=Tornado+Warning&alert=cover-nyc', { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  await expect(main.getByTestId('warning-state-filter')).toHaveValue('NY');
  await expect(main.getByTestId('warning-event-filter')).toHaveValue('Tornado Warning');
  const radarLink = main.getByRole('link', { name: 'Open radar for this polygon' });
  await expect(radarLink).toBeVisible();
  await expect(main.getByRole('link', { name: 'Official NWS alert' })).toHaveAttribute('href', 'https://api.weather.gov/alerts/cover-nyc');
  await radarLink.click();
  await expect(page).toHaveURL(/\/radar\?.*warning=cover-nyc/);
  await expect(page.getByText('Tornado Warning — New York County', { exact: true })).toBeVisible();
  const back = page.getByRole('link', { name: 'Back to warning' });
  const href = await back.getAttribute('href');
  const returnTo = new URL(href!, 'http://localhost').searchParams.get('returnTo');
  expect(returnTo).toContain('state=NY');
  expect(returnTo).toContain('event=Tornado+Warning');
  expect(returnTo).toContain('alert=cover-nyc');
});

test('keeps the point warning and its detail when national data lacks that area', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const local = {
    ...covering, id: 'local-winter', warningEventId: 'winter', event: 'Winter Storm Warning',
    geometry: null, headline: 'Snow in New York County', instruction: 'Local winter instructions.',
    description: 'Winter weather.',
  }
  const other = { ...local, id: 'other-winter', areaDesc: 'Other county', ugc: ['NYC119'], instruction: 'Other instructions.' }
  await page.route('**/api/weather/alerts**', async route => {
    const query = new URL(route.request().url()).searchParams
    const alerts = query.has('harm') ? [] : query.has('point') ? [local] : [other]
    await route.fulfill({ json: { alerts } })
  })
  await page.goto('/warnings?event=Tornado+Warning', { waitUntil: 'domcontentloaded' })
  const main = page.getByRole('main')
  await expect(main.getByTestId('warning-lane-elsewhere-in-the-us')).toBeVisible()
  await main.getByTestId('warning-pin-input').fill('New York, NY')
  await main.getByRole('button', { name: 'Set pin', exact: true }).click()
  const lane = main.getByTestId('warning-lane-on-you')
  await expect(lane.getByText('Winter Storm Warning', { exact: true })).toBeVisible()
  await expect(lane).toContainText('New York County')
  const instructions = lane.getByText('Read official instructions', { exact: false })
  await expect(instructions).toBeInViewport()
  await instructions.click()
  await expect(lane.getByText('Local winter instructions.')).toBeVisible()
  await expect(main.getByRole('link', { name: 'Official NWS alert' })).toHaveAttribute('href', /local-winter$/)
  await expect(main.getByTestId('warning-event-filter')).toHaveValue('Tornado Warning')
  await expect(main.getByTestId('warning-lane-elsewhere-in-the-us')).not.toContainText('Other county')
  await page.route('**/api/weather/alerts**', route => {
    if (new URL(route.request().url()).searchParams.has('point')) return route.fulfill({ status: 503 })
    return route.fallback()
  })
  await main.getByRole('button', { name: 'Refresh now' }).click()
  await expect(lane).toContainText('Current local alert status is unknown.')
  await expect(lane.getByText('0', { exact: true })).toHaveCount(0)
  await expect(main.getByRole('link', { name: 'Check this location at the National Weather Service' })).toBeVisible()
})

test('US activity links the verified areas and history without disturbing the pin or filters', async ({page}) => {
  const now = Date.now()
  const id = 'KOKX.TO.W.0001.2026'
  const matched = { ...covering, warningEventId:id, senderName:'NWS New York' }
  const other = { ...matched, id:'other-area', ugc:['NYC119'], areaDesc:'Second area', geometry: nearbyCell.geometry }
  const activity = { id:'snapshot', sourceAt:new Date(now).toISOString(), publishedAt:new Date(now).toISOString(),
    version:1, segments:2, counts:{warning:1,watch:0,advisory:0,other:0}, complete:true, marine:0,
    drivers:[{key:id,label:matched.event,detail:matched.areaDesc,ids:[matched.id,other.id]}] }
  await page.route('**/api/weather/alerts?detail=1', route=>route.fulfill({json:{alerts:[matched,other],activity}}))
  await page.route('**/api/weather/alerts/history', route=>route.fulfill({json:{history:{
    trace:[{at:now-300000,value:2},{at:now,value:1}],end:now,changes:null,high:null,hour:null,halfHour:null,
  }}}))
  await page.goto('/warnings?event=Flash+Flood+Warning')
  const panel = page.locator('#us-activity')
  await expect(panel.getByText('Warning history')).toBeVisible()
  await expect(panel.getByText('1 in the latest sample')).toBeVisible()
  await panel.getByRole('button',{name:/Tornado Warning/}).click()
  await expect(page.getByRole('button',{name:'Second area'})).toBeVisible()
  await page.getByRole('button',{name:'Second area'}).click()
  await expect(page.getByRole('link',{name:'Official NWS alert'})).toHaveAttribute('href',/other-area$/)
  const detailHref = await page.getByRole('link', { name: 'Full warning', exact: true }).getAttribute('href')
  const returnUrl = new URL(detailHref!, page.url()).searchParams.get('returnTo')!
  expect(new URL(returnUrl, page.url()).searchParams.get('scope')).toBe(id)
  expect(new URL(returnUrl, page.url()).searchParams.get('snapshot')).toBe(activity.id)
  await page.goBack()
  await expect(page.getByTestId('warning-event-filter')).toHaveValue('Flash Flood Warning')
  await page.getByRole('button',{name:'Clear filters'}).click()
  await expect(page.getByTestId('warning-event-filter')).toHaveValue('all')
  await expect(page.getByText('Weather Intensity Score')).toHaveCount(0)
  await page.goto(returnUrl)
  await expect(page.getByRole('button', { name: 'Second area' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Official NWS alert' })).toHaveAttribute('href', /other-area$/)
  await expect(page.getByTestId('warning-event-filter')).toHaveCount(0)
})

test('closes an open mobile menu on same-page US alerts navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const toggle = page.getByRole('button', { name: 'Toggle navigation menu' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('link', { name: 'US alerts', exact: true }).press('Enter')
  await expect(page).toHaveURL(/warnings#us-activity$/)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false', {timeout: 2500})
  await expect(page.locator('#us-activity')).toBeInViewport()
})

test('keeps the local warning separate from three independent SPC days and deep-links the forecast map', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  const requests: string[] = []
  // Stay close to the live warning fixtures and at least one full minute
  // from the next 12Z rollover, even if the run starts at 11:59:59 UTC.
  const now = Math.ceil(Date.now() / 60_000) * 60_000
  await page.clock.setFixedTime(now)
  const dayMs = 86_400_000
  const noon = Math.floor((now - dayMs / 2) / dayMs) * dayMs + dayMs / 2
  const iso = (t: number) => new Date(t).toISOString()
  await page.route('**/api/weather/spc-outlook**', route => {
    const url = new URL(route.request().url())
    requests.push(url.search)
    const day = Number(url.searchParams.get('day'))
    if (day === 2) return route.fulfill({ status: 404, json: { error: 'Missing' } })
    return route.fulfill({ json: {
      type: 'FeatureCollection',
      forecast: {
        day, scope: 'CONUS', complete: true, version: 1, provider: 'SPC',
        issued: iso(now - 60000), valid: iso(noon + (day - 1) * dayMs),
        expires: iso(noon + day * dayMs), displayUntil: iso(noon + dayMs),
      },
      features: day === 3 ? [] : [
        { type: 'Feature', geometry: covering.geometry, properties: { LABEL: 'MRGL' } },
        { type: 'Feature', geometry: elsewhereCell.geometry, properties: { LABEL: 'HIGH' } },
      ],
      noRiskLabel: day === 3 ? 'No Thunderstorms Forecast' : null,
    } })
  })
  const main = page.getByRole('main')
  await main.getByTestId('warning-pin-input').fill('New York, NY')
  await main.getByRole('button', { name: 'Set pin' }).click()
  await dismissWarningTakeoverIfPresent(page)
  const warning = main.getByTestId('warning-lane-on-you')
  await expect(warning).toContainText('Tornado Warning')
  const toggle = main.getByRole('button', { name: /Thunderstorm outlook/ })
  await toggle.press('Enter')
  const region = (n: number) => main.getByRole('region', { name: 'Day ' + n, exact: true })
  await expect(region(1)).toContainText('At your pinMarginal')
  await expect(region(1)).toContainText('National maximumHigh')
  await expect(region(2)).toContainText('Outlook unavailable')
  await expect(region(2).getByRole('link', { name: 'Day 2 map' })).toHaveCount(0)
  await expect(region(3)).toContainText('No Thunderstorms Forecast')
  await expect(region(3)).toContainText('No outlined risk at this pin')
  await expect(warning).toContainText('Tornado Warning')
  expect(requests.sort()).toEqual([1, 2, 3].map(day => '?day=' + day + '&type=cat'))
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await main.locator('#spc-days').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  let mapUnavailable = true
  await page.route('**/api/weather/spc-outlook?day=3&type=cat', route => mapUnavailable
    ? route.fulfill({ status: 503, json: { error: 'Unavailable' } })
    : route.fallback())
  await region(3).getByRole('link', { name: 'Day 3 map' }).click()
  await expect(page).toHaveURL(/severe\?spcDay=3#spc-outlook/)
  const map = page.locator('#spc-outlook')
  await expect(map.getByRole('button', { name: 'Day 3' })).toHaveAttribute('aria-pressed', 'true')
  const retry = map.getByRole('button', { name: 'Retry outlook map' })
  await expect(retry).toBeVisible()
  mapUnavailable = false
  await retry.click()
  await expect(map.getByText('No Thunderstorms Forecast')).toBeVisible()
  await expect(retry).toHaveCount(0)
  await map.getByRole('button', { name: 'Day 1' }).click()
  await expect(map.getByRole('button', { name: 'Day 1' })).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(map.getByRole('button', { name: 'Day 3' })).toHaveAttribute('aria-pressed', 'true')
})
