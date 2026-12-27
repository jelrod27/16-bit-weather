import { test, expect } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/news/rss**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        sections: [],
        activeIds: [],
        sources: [],
        lastUpdated: new Date().toISOString(),
      }),
    })
  );
  await page.goto('/news', { waitUntil: 'domcontentloaded' });
});

test('renders the Earth & Space News shell', async ({ page }) => {
  await expect(page).toHaveTitle(/Weather News/i);
  await expect(
    page.getByRole('heading', { name: /EARTH & SPACE NEWS/i }).first()
  ).toBeVisible({ timeout: 30000 });
});

test('exposes category filters', async ({ page }) => {
  await expect(page.getByText(/QUAKES/i).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/VOLCANOES/i).first()).toBeVisible({ timeout: 30000 });
});

test('shows the freshness indicator after a successful load', async ({ page }) => {
  await expect(page.getByText(/Feed assembled/i).first()).toBeVisible({ timeout: 30000 });
});
