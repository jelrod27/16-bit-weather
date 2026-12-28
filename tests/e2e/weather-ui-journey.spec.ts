import { test, expect } from './fixtures'
import { dismissWarningTakeoverIfPresent, stubHomeHubApis, stubRadarApis, stubWeatherApis } from '../fixtures/utils'

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`Connected weather views at ${viewport.width}px`, () => {
    test.use({ viewport })

    test('Hourly keeps the menu and a direct route home without a location', async ({ page }) => {
      await stubWeatherApis(page)
      await stubHomeHubApis(page)
      await page.goto('/hourly')
      await expect(page.getByText('Choose a location to see its hourly forecast.')).toBeVisible()
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      const nav = page.getByRole('navigation', { name: 'Main navigation' })
      await expect(nav).toHaveCount(1)
      if (viewport.width < 1280) await nav.getByRole('button', { name: 'Toggle navigation menu' }).click()
      await expect(nav.getByRole('link', { name: 'HOME', exact: true })).toHaveAttribute('href', '/')
      await nav.getByRole('link', { name: '16-Bit Weather home' }).click()
      await expect(page).toHaveURL('/')
    })

    test('forecast, hourly, radar and a lesson keep the viewed city on the return journey', async ({ page }) => {
      await stubWeatherApis(page, { cityName: 'London', country: 'GB', lat: 51.5, lon: -0.12 })
      await stubHomeHubApis(page)
      await stubRadarApis(page)
      // Reproduce a slow lesson response while radar frames continue advancing.
      await page.route('**/education/weather-skills?**', async route => {
        await new Promise(resolve => setTimeout(resolve, 1800))
        await route.continue()
      })
      await page.goto('/weather/london-uk?location=51.5%2C-0.12')

      const brief = page.getByRole('region', { name: 'Next few hours' })
      await expect(brief).toContainText('London')
      await expect(brief).toContainText('Precipitation chance')
      await dismissWarningTakeoverIfPresent(page)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(10)
      const duplicateRequests: string[] = []
      page.on('request', request => {
        const path = new URL(request.url()).pathname
        if (['/api/open-meteo/forecast', '/api/open-meteo/air-quality', '/api/weather/pollen'].includes(path)) {
          duplicateRequests.push(path)
        }
      })
      await brief.getByRole('link', { name: 'Hourly details' }).click()
      await expect(page).toHaveURL(/\/hourly\?.*lat=51.5&lon=-0.12/)
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
      const hour = page.getByRole('button', { name: /^Details for/ }).nth(1)
      await hour.focus()
      await page.keyboard.press('Enter')
      await expect(hour).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('region', { name: 'Selected hour details' })).toBeVisible()
      expect(duplicateRequests).toEqual([])

      await page.getByRole('navigation', { name: /Weather views for London/ }).getByRole('link', { name: 'Radar', exact: true }).click()
      await expect(page.getByTestId('radar-top-bar')).toContainText('London')
      await expect(page.getByRole('link', { name: 'Back to hourly' })).toHaveAttribute('href', /\/hourly\?.*lat=51.5&lon=-0.12/)
      if (viewport.width < 640) await page.getByRole('button', { name: 'Play', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
      if (viewport.width < 640) await page.getByRole('button', { name: 'Controls', exact: true }).click()
      await page.getByRole('link', { name: 'Read this radar', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Read the legend before the color' })).toBeVisible()
      await page.getByRole('button', { name: '3. Forecast' }).click()
      await expect(page.getByText(/hour ending at the listed time/)).toBeVisible()
      await page.getByRole('link', { name: 'Back to your weather' }).first().click()
      await page.getByRole('link', { name: 'Back to hourly' }).click()
      await page.getByRole('link', { name: 'Back to forecast', exact: true }).click()
      await expect(page).toHaveURL(/\/weather\/.*location=51.5%2C-0.12/)
      await expect(page.getByRole('heading', { level: 1 })).toContainText('London')
      const size = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }))
      expect(size.content).toBeLessThanOrEqual(size.viewport)
    })

    test('returns from playing radar while the hourly page loads slowly', async ({ page }) => {
      await stubWeatherApis(page, { cityName: 'London', country: 'GB', lat: 51.5, lon: -0.12 })
      await stubHomeHubApis(page)
      await stubRadarApis(page)
      await page.route('**/hourly?**', async route => {
        await new Promise(resolve => setTimeout(resolve, 1800))
        await route.continue()
      })
      const returnTo = encodeURIComponent('/hourly?lat=51.5&lon=-0.12&city=London')
      await page.goto(`/radar?lat=51.5&lon=-0.12&label=London&returnTo=${returnTo}`)
      await expect(page.getByTestId('radar-top-bar')).toContainText('London')
      if (viewport.width < 640) await page.getByRole('button', { name: 'Play', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Back to hourly' }).click()
      await expect(page).toHaveURL(/\/hourly\?lat=51.5&lon=-0.12/)
      await expect(page.getByRole('button', { name: /^Details for/ }).first()).toBeVisible()
    })

    test('one travel mode and day choice control the whole outlook', async ({ page }) => {
      await page.route('**/api/travel/corridors**', route => route.fulfill({ json: { corridors: [] } }))
      await page.goto('/travel')
      const mode = page.getByRole('group', { name: 'Travel mode', exact: true })
      const day = page.getByRole('group', { name: 'Day', exact: true })
      await expect(mode).toHaveCount(1)
      await expect(day).toHaveCount(1)
      await mode.getByRole('button', { name: 'Drive', exact: true }).click()
      await day.getByRole('button', { name: 'Tomorrow', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'U.S. driving outlook · Tomorrow' })).toBeVisible()
      await mode.getByRole('button', { name: 'Fly', exact: true }).click()
      await expect(day.getByRole('button', { name: 'Today', exact: true })).toHaveAttribute('aria-pressed', 'true')
      await expect(day.getByRole('button', { name: 'Tomorrow', exact: true })).toBeDisabled()
      await expect(page.getByText(/Future-day flight forecasts are unavailable/)).toBeVisible()
      await expect(page.getByRole('heading', { name: 'U.S. airport conditions · Live' })).toBeVisible()
    })
  })
}

test('the narrow phone header fits the full wordmark alongside alerts and menu', async ({ page }) => {
  await page.goto('/education/weather-skills')
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  const brand = nav.getByRole('link', { name: '16-Bit Weather home' })
  await expect(brand).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 360, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(brand).toHaveText('16-BIT WEATHER')
    expect(await brand.evaluate(link => link.scrollWidth - link.clientWidth), String(width)).toBeLessThanOrEqual(0)
    await expect(nav.getByRole('link', { name: 'US alerts' })).toBeInViewport({ ratio: 1 })
    await expect(nav.getByRole('button', { name: 'Toggle navigation menu' })).toBeInViewport({ ratio: 1 })
  }
})
