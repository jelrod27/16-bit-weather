import { test, expect } from './fixtures';
import { seedFreshWeatherCache, stubHomeHubApis, stubWeatherApis } from '../fixtures/utils';

test.beforeEach(async ({ page }) => {
  await seedFreshWeatherCache(page);
  await stubWeatherApis(page);
  await stubHomeHubApis(page, { warnings: false });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
});

test('displays main weather search component', async ({ page }) => {
  const trigger = page.getByRole('button', { name: /Change location/ });
  await trigger.click();
  const input = page.getByTestId('location-search-input');
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(input).toBeHidden();
  await trigger.click();
  await expect(input).toBeFocused();
});

test('displays home hub discovery cards', async ({ page }) => {
  const hub = page.getByTestId('home-hub');
  await expect(hub).toBeVisible({ timeout: 30000 });
  await expect(hub.getByRole('heading', { name: /LOCAL WEATHER & GLOBAL UPDATES/i })).toBeVisible();
  await expect(hub.getByTestId('home-hub-card').first()).toBeVisible();
});

test('responsive layout on mobile', async ({ page }) => {
  // Set mobile viewport
  await page.setViewportSize({ width: 375, height: 667 });

  const trigger = page.getByRole('button', { name: /Change location/ });
  await expect(trigger.getByText('Change', { exact: true })).toBeVisible();
  await trigger.click();
  await expect(page.getByTestId('location-search-input')).toBeFocused();
  await expect(page.getByRole('button', { name: /Close search/ })).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('opens About from the home page', async ({ page }) => {
  await page.locator('a[href="/about"]:visible').first().click();
  await expect(page).toHaveURL('/about');
  await expect(page.getByRole('heading', { name: /Retro Soul|About/i }).first()).toBeVisible();
});

test('disables search when the local rate limit is exhausted', async ({ page }) => {
  await page.evaluate(() => {
    const now = Date.now();
    const requests = Array.from({ length: 61 }, (_, index) => now - index * 1000);
    localStorage.setItem('weather-app-rate-limit', JSON.stringify({ requests, lastReset: now }));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Change location/ }).click();
  const searchInput = page.getByTestId('location-search-input');
  await expect(searchInput).toBeDisabled();
  await expect(searchInput).toHaveAttribute('placeholder', /Rate limit reached/i);
});

test('displays current temperature, daily forecast and environmental readings', async ({ page }) => {
  await expect(page.getByTestId('temperature-value')).toHaveText(/\d+°[FC]?/);
  await expect(page.getByRole('button', { name: /Forecast for/i }).first()).toBeVisible();
  await expect(page.getByText(/humidity/i).first()).toBeVisible();
  await expect(page.getByText(/UV Index/i).first()).toBeVisible();
});
