import { test, expect } from './fixtures';
import { stubHomeHubApis, stubWeatherApis } from '../fixtures/utils';

test('Fremont shows the watch and three advisories even without an urgent warning', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubWeatherApis(page, { cityName: 'Fremont', country: 'US', lat: 37.5483, lon: -121.9886 });
  await stubHomeHubApis(page, { warnings: false });
  await page.route('**/api/weather/alerts**', route => {
    const query = new URL(route.request().url()).searchParams;
    const local = query.get('point') === '37.5483,-121.9886' && !query.has('harm');
    const alerts = local ? ['Flood Advisory', 'Wind Advisory', 'Coastal Flood Advisory', 'Flood Watch'].map((event, i) => ({
      id: 'fremont-' + i, event, headline: event + ' issued by NWS', geometry: null,
      severity: i === 3 ? 'Severe' : 'Minor', urgency: 'Expected', expires: '2099-01-01T00:00:00Z',
    })) : [];
    return route.fulfill({ json: { alerts, total: alerts.length, freshness: 'live-fallback', checkedAt: new Date().toISOString() } });
  });
  await page.goto('/weather/fremont-ca?location=37.5483%2C-121.9886');
  const card = page.getByTestId('local-warning');
  await expect(card).toHaveAttribute('data-warning-state', 'active');
  await expect(card).toHaveAttribute('href', '/warnings/fremont-3');
  await expect(page.getByRole('link', { name: 'View all alerts', exact: true })).toHaveAttribute('href', '/warnings');
  await expect(card).toContainText('Flood Watch');
  await expect(card).toContainText('4 active alerts');
  await expect(card).toContainText('Flood Advisory · Wind Advisory · Coastal Flood Advisory');
  await expect(card).not.toContainText(/no active alerts|4 warnings/i);
});

test('View all alerts keeps the exact device point when the display label cannot be geocoded', async ({ page, context }) => {
  const lat = 37.54827;
  const lon = -121.98857;
  await context.setGeolocation({ latitude: lat, longitude: lon });
  await context.grantPermissions(['geolocation']);
  await stubWeatherApis(page, { cityName: 'Fremont', country: 'US', lat, lon });
  await stubHomeHubApis(page, { warnings: false });
  await page.route('**/api/weather/geocoding**', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.has('lat')) return route.fulfill({ json: [{ name: 'Fremont', state: 'CA', postcode: '94536', country: 'US', lat, lon }] });
    return route.fulfill({ status: 404, json: [] });
  });
  await page.route('**/api/weather/alerts**', route => {
    const params = new URL(route.request().url()).searchParams;
    const match = params.get('point') === `${lat},${lon}` && !params.has('harm');
    const alerts = match ? ['Flood Watch', 'Wind Advisory'].map((event, i) => ({
      id: 'device-' + i, event, headline: event, areaDesc: 'Bay Shoreline', geometry: null,
      severity: 'Moderate', urgency: 'Expected', expires: '2099-01-01T00:00:00Z',
    })) : [];
    return route.fulfill({ json: { alerts, total: alerts.length, freshness: 'live-fallback', checkedAt: new Date().toISOString() } });
  });
  await page.goto('/');
  await expect(page.getByTestId('local-warning')).toContainText('2 active alerts');
  await page.getByRole('link', { name: 'View all alerts', exact: true }).click();
  await expect(page.getByTestId('warning-pin-status')).toContainText('Fremont, CA 94536');
  const lane = page.getByTestId('warning-lane-on-you');
  await expect(lane.getByRole('button')).toHaveCount(2);
  await expect(lane).toContainText('Flood Watch');
  await expect(lane).toContainText('Wind Advisory');
  await page.getByTestId('warning-pin-input').fill('Unknown town');
  await page.getByRole('button', { name: 'Set pin', exact: true }).click();
  await expect(lane).toContainText('Could not locate this pin');
  await expect(lane.getByRole('button')).toHaveCount(0);
});
