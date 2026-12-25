import { test, expect } from './fixtures'

const publicPages = [
  '/weather/london',
  '/read-your-sky',
  '/education/cloud-types/lenticular',
  '/education/phenomena/ball-lightning',
  '/education/weather-skills',
  '/education/cloud-types/cirrus',
  '/stargazer/objects/M31',
  '/stargazer/objects/M45',
]

// Verify the initial document before hydration, including the production
// canonical on protected previews. A firewall challenge is not page content.
test.describe('Public search pages', () => {
  test.use({ javaScriptEnabled: false })
  for (const path of publicPages) {
    test(`serves indexable HTML at ${path}`, async ({ page }) => {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' })
      expect(response?.headers()['x-vercel-mitigated']).not.toBe('challenge')
      expect(response?.status()).toBe(200)
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.16bitweather.co' + path)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow')
      await expect(page.locator('h1').first()).toHaveText(/\S/)
      await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached()
    })
  }
})
