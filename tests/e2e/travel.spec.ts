import { test, expect } from './fixtures';

/**
 * Smoke coverage for /travel (Travel Hub).
 *
 * The page is a client component that lazily fetches corridor forecasts.
 * We stub that endpoint with an empty payload so the test is deterministic
 * and assert on the static shell (title, heading and guide links) that
 * renders independently of fetch state.
 */
test.beforeEach(async ({ page }) => {
  await page.route('**/api/travel/corridors**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ corridors: [] }),
    })
  );
  await page.goto('/travel', { waitUntil: 'domcontentloaded' });
});

test('renders the Travel Hub with links to city climate guides', async ({ page }) => {
  await expect(page).toHaveTitle(/Travel Weather/i);
  await expect(
    page.getByRole('heading', { name: /Travel Hub/i }).first()
  ).toBeVisible({ timeout: 30000 });
  const region = page.getByRole('region', { name: 'Choosing when to travel?' });
  for (const slug of ['phoenix-az', 'los-angeles-ca', 'houston-tx', 'philadelphia-pa']) {
    await expect(region.locator(`a[href="/weather/${slug}"]`)).toBeVisible();
  }
  await expect(region.getByRole('link', { name: 'Browse all city climate guides' })).toHaveAttribute('href', '/weather');
});
