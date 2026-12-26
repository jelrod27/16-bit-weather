import { test, expect } from './fixtures';
import { isRemotePreviewTarget, setupMockAuth, setupStableApp, stubRadarApis, stubSupabaseProfile, waitForRadarToLoad } from '../fixtures/utils';

test.beforeEach(async ({ page }) => {
  await setupStableApp(page);
});

test('restores the guest theme on reload without reseeding storage', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('weather-edu-theme', 'nord'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'nord');
  await page.getByRole('button', { name: /Change location/ }).click();
  await expect(page.getByTestId('location-search-input')).toBeVisible();
});

test.describe('Dashboard themes', () => {
  test.skip(isRemotePreviewTarget(), 'Requires the local account fixture');

  test.beforeEach(async ({ page }) => {
    await setupMockAuth(page);
    await stubSupabaseProfile(page, {
      id: '00000000-0000-0000-0000-000000000000',
      username: 'testuser',
      email: 'test@example.com',
    });
    await stubRadarApis(page);
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  });

  for (const [theme, label] of [['synthwave84', /Synthwave/i], ['matrix', /Terminal Green/i]] as const) {
    test(`applies ${theme} and keeps radar visible after navigation`, async ({ page }) => {
      await page.getByTestId('theme-panel').getByRole('heading', { name: label }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('body')).toHaveClass(new RegExp(`\\btheme-${theme}\\b`));

      await page.goto('/radar?location=New%20York');
      await waitForRadarToLoad(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const radar = page.locator('[data-radar-container]').first();
      await expect(radar).toHaveCSS('backdrop-filter', 'none');
      await expect(radar).not.toHaveCSS('opacity', '0');
    });
  }
});
