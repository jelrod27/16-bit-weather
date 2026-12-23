import { test, expect } from './fixtures';
import { beginnerStargazerFixture } from '../fixtures/beginner-stargazer-fixture';
import type { StargazerData } from '../../lib/stargazer/types';
import type { Page } from '@playwright/test';

const now = Date.parse('2026-09-27T00:00:00Z');
const url = '/stargazer?lat=40.7128&lon=-74.006&q=New+York';
async function load(page: Page, data = beginnerStargazerFixture(), href = url): Promise<void> {
  await page.route('**/api/stargazer?**', route => route.fulfill({ json: data }));
  await page.goto(href);
  await expect(page.getByText(`Observing place: ${data.location.displayName}`)).toBeVisible();
}
test.beforeEach(async ({ page, javaScriptEnabled }) => {
  if (javaScriptEnabled === false) return;
  await page.clock.setFixedTime(now);
  await load(page);
});
test('moves between beginner and detailed panels without dropping observing context', async ({ page }) => {
  await page.getByRole('link', { name: 'Detailed conditions', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Conditions/i })).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/#conditions$/);
  await page.getByRole('tab', { name: /Start here/i }).click();
  await expect(page.getByRole('heading', { name: 'Try this hour' })).toBeVisible();
  await page.getByRole('tab', { name: /Targets/i }).click();
  await expect(page.getByRole('tab', { name: /Targets/i })).toHaveAttribute('aria-selected', 'true');
});

test('loads the observing hour first and fetches ISS passes and launches in their own tabs', async ({ page }) => {
  const requested: string[] = [];
  let finishIss!: () => void;
  const waitingForIss = new Promise<void>(resolve => { finishIss = resolve; });
  await page.route('**/api/stargazer/iss?**', async route => {
    requested.push('iss');
    await waitingForIss;
    await route.fulfill({ json: [] });
  });
  await page.route('**/api/stargazer/launches', route => {
    requested.push('launches');
    return route.fulfill({ json: [] });
  });

  try {
    const forecastRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/api/stargazer');
    await page.reload();
    expect(new URL((await forecastRequest).url()).searchParams.get('view')).toBe('forecast');
    await expect(page.getByRole('heading', { name: 'Try this hour' })).toBeVisible();
    expect(requested).toEqual([]);

    await page.getByRole('tab', { name: /Events/ }).click();
    await expect(page.getByText('Loading ISS passes…')).toBeVisible();
    await expect.poll(() => requested).toContain('iss');
    expect(requested).not.toContain('launches');
    await page.getByRole('tab', { name: /Start here/ }).click();
    await expect(page.getByRole('heading', { name: 'Try this hour' })).toBeVisible();
    await page.getByRole('tab', { name: /Launches/ }).click();
    await expect(page.getByText('No upcoming launches returned by the provider.')).toBeVisible();
    expect(requested).toContain('launches');
  } finally {
    finishIss();
  }
});
for (const [theme, width] of [['daybreak', 390], ['daybreak', 1280], ['nord', 390]] as const) {
  test(`keeps the beginner controls readable at ${width}px in ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(value => localStorage.setItem('weather-edu-theme', value), theme);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.getByRole('heading', { name: 'Try this hour' })).toBeVisible();
    await page.getByRole('radio', { name: 'Binoculars', exact: true }).check();
    await expect(page.getByRole('radio', { name: 'Binoculars', exact: true })).toBeChecked();
    await expect(page).toHaveURL(/equipment=binoculars/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`weather-pr6-${theme}-${width}.png`), fullPage: true });
  });
}

test('keeps city, hour and equipment through a finding guide and back', async ({ page }) => {
  await page.getByRole('radio', { name: 'Binoculars', exact: true }).check();
  await page.getByLabel('Observing hour', { exact: true }).selectOption(String(now + 7200000));
  await page.getByRole('link', { name: 'Finding guide for Andromeda Galaxy' }).click();
  await expect(page.getByRole('heading', { name: /How to find/ })).toBeVisible();
  await expect(page.getByText(/midpoint of the selected/)).toBeVisible();
  await expect(page).toHaveURL(/at=2026-09-27T02/);
  await page.getByRole('link', { name: /Back to Stargazer/ }).click();
  await expect(page.getByRole('radio', { name: 'Binoculars', exact: true })).toBeChecked();
  await expect(page.getByLabel('Observing hour', { exact: true })).toHaveValue(String(now + 7200000));
  await expect(page.getByText('Observing place: New York')).toBeVisible();
});
test('supports keyboard tab navigation and catalog discovery with preserved context', async ({ page }) => {
  const start = page.getByRole('tab', { name: /Start here/ });
  await start.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /Conditions/ })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: /Launches/ })).toBeFocused();
  await page.keyboard.press('Home');
  await page.getByRole('link', { name: 'Browse the full catalog' }).click();
  await expect(page.getByRole('status').filter({ hasText: '151 of 151 objects' })).toBeVisible();
  await page.getByRole('searchbox').fill('seven sisters');
  await expect(page.getByRole('status').filter({ hasText: '1 of 151 objects' })).toBeVisible();
  await page.getByRole('link', { name: /M45/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/q=New\+York/);
  await expect(page.getByRole('heading', { name: /How to find/ })).toBeVisible();
});
test('keeps beginner planning useful when seeing and transparency are unavailable', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Try this hour' })).toBeVisible();
  await page.getByRole('tab', { name: /Conditions/ }).click();
  await expect(page.getByText('Seeing and transparency data unavailable.')).toBeVisible();
  await expect(page.getByText('--', { exact: true }).first()).toBeVisible();
});
for (const issue of ['clouds', 'weather-code', 'missing'] as const) {
  test(`does not recommend a ${issue} hour`, async ({ page }) => {
    const data = beginnerStargazerFixture();
    for (const hour of data.beginnerNight!.hours) { hour.weather.issues = [issue]; if (issue === 'missing') hour.weather.cloudLow = hour.weather.cloudHigh = null; }
    await load(page, data);
    await expect(page.getByRole('heading', { name: 'Inspect this hour' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Try this hour' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Learn to look' })).toBeVisible();
  });
}
test('withholds stale suggestions and explains malformed shared-hour recovery', async ({ page }) => {
  const data = beginnerStargazerFixture();
  data.weatherRetrievedAt = new Date(now - 31 * 60000).toISOString();
  await load(page, data, `${url}&at=bad`);
  await expect(page.getByRole('heading', { name: 'Refresh to plan this night' })).toBeVisible();
  await expect(page.getByText(/shared hour.*replaced/)).toBeVisible();
});
test('recovers from a failed provider with retry and static lessons', async ({ page }) => {
  await page.route('**/api/stargazer?**', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
  await page.reload();
  await expect(page.getByText(/Forecast unavailable/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Learn to look' })).toBeVisible();
  await page.route('**/api/stargazer?**', route => route.fulfill({ json: beginnerStargazerFixture() }));
  await page.getByRole('button', { name: 'Refresh forecast' }).click();
  await expect(page.getByRole('heading', { name: 'Try this hour' })).toBeVisible();
});
test('disambiguates repeated local hours across a DST boundary', async ({ page }) => {
  const dstNow = Date.parse('2026-11-01T04:00:00Z');
  await page.clock.setFixedTime(dstNow);
  await load(page, beginnerStargazerFixture(dstNow));
  const hour = page.getByLabel('Observing hour', { exact: true });
  await expect(hour.locator('option').first()).toHaveText(/1:00 AM GMT-4.*1:00 AM GMT-5/);
  await expect(hour.locator('option').nth(1)).toHaveText(/1:00 AM GMT-5.*2:00 AM GMT-5/);
});
test('explains polar daylight without inventing dark-sky targets', async ({ page }) => {
  const data: StargazerData = { ...beginnerStargazerFixture(), location: { lat: 69.65, lon: 18.96, displayName: 'Tromsø', timezone: 'Europe/Oslo' } };
  data.darkWindow = { ...data.darkWindow, status: 'none', sunset: null, sunrise: null };
  data.beginnerNight = { hours: [] };
  await load(page, data, '/stargazer?lat=69.65&lon=18.96&q=Tromso');
  await expect(page.getByText(/No astronomical darkness this night/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No complete future hour available' })).toBeVisible();
});
test.describe('prerendered observing guide links', () => {
  test.use({ javaScriptEnabled: false });

  test('exposes a catalog and adjacent targets before hydration', async ({ page }) => {
    await page.goto('/stargazer/objects/M31');
    await expect(page.getByRole('link', { name: 'Deep-sky catalog' })).toHaveAttribute('href', '/stargazer/objects');
    const companion = page.getByRole('link', { name: /^M32 / });
    await expect(companion).toHaveAttribute('href', '/stargazer/objects/M32');
    await companion.click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('M32');
  });
});

test('lets direct object-guide visitors find the object from a city they choose', async ({ page }) => {
  await page.route('**/api/weather/geocoding?**', async route => {
    const query = new URL(route.request().url()).searchParams.get('q');
    await route.fulfill(query === 'Springfield' ? { json: [
      { name: 'Springfield', state: 'IL', country: 'US', lat: 39.8, lon: -89.64, timezone: 'America/Chicago' },
      { name: 'Springfield', state: 'MA', country: 'US', lat: 42.1, lon: -72.59, timezone: 'America/New_York' },
    ] } : { status: 404, json: { error: 'Location not found' } });
  });
  await page.goto('/stargazer/objects/M31');
  const guide = page.getByRole('region', { name: 'How to find Andromeda Galaxy' });
  await expect(guide.getByText('Choose a city to calculate where to look.')).toBeVisible();
  await guide.getByRole('searchbox', { name: 'Observing city' }).fill('Unknown City');
  await guide.getByRole('button', { name: 'Search' }).click();
  await expect(guide.getByRole('status')).toHaveText(/No cities found/);
  await guide.getByRole('searchbox', { name: 'Observing city' }).fill('Springfield');
  await guide.getByRole('searchbox', { name: 'Observing city' }).press('Enter');
  await guide.getByRole('button', { name: 'Springfield, MA, US' }).click();
  await expect(page).toHaveURL(/\/stargazer\/objects\/M31\?.*tz=America%2FNew_York/);
  await expect(guide.getByText(/Springfield, MA, US.*GMT-4/)).toBeVisible();
  await expect(guide.locator('figcaption')).toBeVisible();
  await page.reload();
  await expect(guide.getByText(/Springfield, MA, US.*GMT-4/)).toBeVisible();
  await page.goBack();
  await expect(guide.getByText('Choose a city to calculate where to look.')).toBeVisible();
});



test('shares an approximate observing area without changing the local plan', async ({ page }) => {
  await page.getByRole('radio', { name: 'Binoculars', exact: true }).check();
  await page.getByLabel('Observing hour', { exact: true }).selectOption(String(now + 7200000));
  const shareLink = page.getByRole('link', { name: 'Share on X', exact: true });
  // Wait for the selected hour's URL transition to reach the rendered share link.
  await expect.poll(async () => {
    const platform = new URL((await shareLink.getAttribute('href'))!);
    return new URL(platform.searchParams.get('url')!).searchParams.get('at');
  }).toBe('2026-09-27T02:00:00.000Z');
  const platform = new URL((await shareLink.getAttribute('href'))!);
  const shared = new URL(platform.searchParams.get('url')!);
  expect(shared.searchParams.get('lat')).toBe('40.7');
  expect(shared.searchParams.get('lon')).toBe('-74');
  expect(shared.searchParams.has('q')).toBe(false);
  expect(shared.searchParams.get('equipment')).toBe('binoculars');
  expect(shared.searchParams.get('at')).toBe('2026-09-27T02:00:00.000Z');
  await expect(page.getByText(/Shared links use an approximate area/)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('lat')).toBe('40.7128');
  await page.route('**/api/stargazer?**', route => {
    const request = new URL(route.request().url());
    const data = beginnerStargazerFixture();
    data.location = { ...data.location, lat: Number(request.searchParams.get('lat')), lon: Number(request.searchParams.get('lon')) };
    return route.fulfill({ json: data });
  });
  await page.goto(shared.pathname + shared.search);
  await expect(page.getByRole('radio', { name: 'Binoculars', exact: true })).toBeChecked();
  await expect(page.getByLabel('Observing hour', { exact: true })).toHaveValue(String(now + 7200000));
  expect(new URL(page.url()).searchParams.get('lat')).toBe('40.7');
});
