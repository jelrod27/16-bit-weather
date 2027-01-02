import { test, expect } from './fixtures'

const publicPages = [
  '/weather/london',
  '/weather/seattle-wa',
  '/blog/severe-storms-on-may-3-1999-a-supercell-thunderstorm-near-bridge-creek',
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

for (const [slug, label, target] of [
  ['virginia-beach-va', 'Best time to visit Virginia Beach', 'best-time-to-visit'],
  ['boston-ma', 'Is Boston humid in summer?', 'summer-humidity'],
]) {
  test(`opens the featured climate answer on /weather/${slug}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/weather/${slug}`, { waitUntil: 'domcontentloaded' })
    // The search control is mounted by the client after the static fallback.
    await expect(page.locator('.forecast-location')).toBeVisible()
    await page.getByRole('link', { name: label, exact: true }).click()
    await expect(page.locator(`#${target}`)).toBeInViewport()
    await expect(page.locator(`#${target}`)).toHaveText(label)
  })
}
