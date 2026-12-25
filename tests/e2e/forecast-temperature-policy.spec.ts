import { test, expect } from './fixtures';
import { stubWeatherApis, stubHomeHubApis, stubRadarApis, dismissWarningTakeoverIfPresent } from '../fixtures/utils';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });

// Service tests exercise source selection; these lock down country/unit plumbing
// and display of the resulting temperature contract on both entry points.
for (const units of ['imperial', 'metric'] as const) {
  for (const entry of ['home', 'city'] as const) {
    test(`${entry} preserves the selected forecast temperatures in ${units}`, async ({ page, context }) => {
      await page.clock.setFixedTime(new Date('2026-10-04T23:00:00Z'));
      await context.setGeolocation({ latitude: 37.6624, longitude: -121.8747 });
      await context.grantPermissions(['geolocation']);
      await page.addInitScript(unitSystem => {
        localStorage.setItem('bitweather_user_preferences', JSON.stringify({
          settings: { units: unitSystem, theme: 'clear-sky', auto_location: true, cacheEnabled: true },
          updatedAt: Date.now(),
        }));
      }, units);
      await stubWeatherApis(page, { cityName: 'Pleasanton', country: 'US', lat: 37.6624, lon: -121.8747 });
      await stubHomeHubApis(page);
      await stubRadarApis(page);
      const metric = units === 'metric';
      let forecastRequests = 0;
      await page.route('**/api/open-meteo/forecast**', route => {
        const query = new URL(route.request().url()).searchParams;
        expect(query.get('country_code')).toBe('US');
        expect(query.get('temperature_unit')).toBe(metric ? 'celsius' : 'fahrenheit');
        expect(Number(query.get('lat'))).toBeCloseTo(37.6624, 3);
        expect(Number(query.get('lon'))).toBeCloseTo(-121.8747, 3);
        forecastRequests += 1;
        const days = Array.from({ length: 7 }, (_, i) => `2026-10-${String(i + 4).padStart(2, '0')}`);
        const hours = Array.from({ length: 48 }, (_, i) =>
          new Date(Date.UTC(2026, 9, 4, 16 + i)).toISOString().slice(0, 16));
        return route.fulfill({ json: {
          latitude: 37.6624, longitude: -121.8747, timezone: 'America/Los_Angeles', utc_offset_seconds: -25200,
          current: { time: hours[0], temperature_2m: metric ? 36 : 97, weather_code: 0, is_day: 1, surface_pressure: 1013, uv_index: 3 },
          daily: {
            time: days, temperature_2m_max: metric ? [37, 37, 38, 37, 35, 31.4, 26.6] : [98, 99, 100, 98, 94, 88.5, 79.9],
            temperature_2m_min: days.map(() => metric ? 16 : 61), weather_code: days.map(() => 0),
            sunrise: days.map(date => `${date}T07:00`), sunset: days.map(date => `${date}T18:45`),
          },
          hourly: {
            time: hours, temperature_2m: hours.map(() => metric ? 30 : 86),
            weather_code: hours.map(() => 0), precipitation_probability: hours.map(() => 0),
            wind_speed_10m: hours.map(() => 5), is_day: hours.map(() => 1),
          },
        } });
      });
      await page.goto(entry === 'home' ? '/' : '/weather/pleasanton-ca?location=37.6624%2C-121.8747');
      await dismissWarningTakeoverIfPresent(page);
      await expect(page.getByRole('button', { name: new RegExp(`Forecast for Friday.*High ${metric ? '31° *C' : '89° *F'}`) })).toBeVisible();
      await expect(page.getByRole('button', { name: new RegExp(`Forecast for Saturday.*High ${metric ? '27° *C' : '80° *F'}`) })).toBeVisible();
      expect(forecastRequests).toBeGreaterThan(0);
      await page.getByRole('region', { name: 'Next few hours' }).getByRole('link', { name: 'Hourly details', exact: true }).click();
      await expect(page).toHaveURL(/\/hourly\?/);
      await expect(page.getByText(metric ? '30°C' : '86°F', { exact: true }).first()).toBeVisible();
      const hours = page.locator('.hourly-forecast-card');
      await expect(hours).toHaveCount(48);
      await hours.last().getByRole('button').click();
      await expect(hours.last().getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    });
  }
}

for (const width of [390, 1440]) {
  test(`forecast actions and daily details at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await stubWeatherApis(page);
    await stubHomeHubApis(page);
    await page.route('**/api/weather/alerts**', route => route.fulfill({ json: { alerts: [] } }));
    await page.goto('/weather/new-york-ny?location=40.7128%2C-74.006');
    const place = page.getByRole('button', { name: /Change location/ });
    const share = page.getByRole('button', { name: 'Share weather' });
    await expect(share).toBeVisible();
    await expect(place).toContainText('New York');
    await expect(page.getByTestId('local-warning')).toBeVisible();
    await page.getByTestId('save-location-button').click();
    await expect(page.getByTestId('auth-gate-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await share.click();
    await expect(page.getByRole('dialog', { name: 'Share Weather' })).toContainText('New York');
    await page.keyboard.press('Escape');
    const day = page.locator('.forecast-day-card').first();
    await day.click();
    await expect(day).toHaveAttribute('aria-expanded', 'true');
    const details = page.getByRole('region', { name: /^Detailed forecast for / });
    await expect(details).toBeVisible();
    await expect(details.getByRole('heading')).toHaveCSS('text-shadow', 'none');
    if (width === 390) {
      await expect(day.locator('xpath=following-sibling::*[1]').getByRole('region', { name: /^Detailed forecast for / })).toBeVisible();
    }
    await day.press('Space');
    await expect(details).toBeHidden();
    await expect(day).toHaveAttribute('aria-expanded', 'false');
  });
}

test('retry keeps the selected city after a provider outage', async ({ page }) => {
  await stubWeatherApis(page);
  await stubHomeHubApis(page);
  await page.route('**/api/weather/alerts**', route => route.fulfill({ json: { alerts: [] } }));
  const requests: string[] = [];
  let unavailable = true;
  await page.route('**/api/open-meteo/forecast**', route => {
    requests.push(route.request().url());
    return unavailable
      ? route.fulfill({ status: 502, json: { error: 'Weather service unavailable' } })
      : route.fallback();
  });
  await page.goto('/weather/new-york-ny');
  const retry = page.getByRole('button', { name: 'Retry forecast' });
  await expect(retry).toBeVisible();
  const attempts = requests.length;
  expect(attempts).toBeGreaterThanOrEqual(2);
  unavailable = false;
  await retry.click();
  await expect(page.getByTestId('temperature-value').first()).toBeVisible();
  expect(requests).toHaveLength(attempts + 1);
  expect(new Set(requests).size).toBe(1);
});
