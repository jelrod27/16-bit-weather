import { test, expect } from './fixtures';
import { stubHomeHubApis, stubWeatherApis } from '../fixtures/utils';
import type { Page } from '@playwright/test';

const supportUrl = 'https://buy.stripe.com/14A3cv3HOaZth0g1AC9fW00';

async function holdLocationRequest(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: () => {
          const root = document.documentElement;
          root.dataset.locationRequests = String(Number(root.dataset.locationRequests || 0) + 1);
        },
      },
    });
  });
}

test.describe('first-visit home', () => {
  test.beforeEach(async ({ page }) => {
    await stubWeatherApis(page);
    await stubHomeHubApis(page);
    await page.route('**/api/weather/alerts**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ alerts: [] }),
    }));
    await page.route('https://ipapi.co/json/', (route) => route.fulfill({ status: 503 }));
    await page.route('https://ipinfo.io/json', (route) => route.fulfill({ status: 503 }));
  });

  test('requests location once while keeping city search usable and hiding city lists', async ({ page }) => {
    let ipLookups = 0;
    page.on('request', (request) => {
      if (/https:\/\/(ipapi\.co|ipinfo\.io)\//.test(request.url())) ipLookups += 1;
    });
    await holdLocationRequest(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-location-requests', '1');
    await expect(page.getByRole('button', { name: 'Waiting for location access' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Get started' })).toHaveCount(0);
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    await expect(page.getByTestId('home-discovery').filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Shuffle cities' })).toHaveCount(0);
    expect(ipLookups).toBe(0);

    const input = page.getByRole('main').getByPlaceholder('Search for a location…');
    await expect(input).toBeEnabled();
    await input.fill('New York, NY');
    await page.getByRole('main').getByRole('button', { name: 'Search for weather' }).click();
    await expect(page).toHaveURL(/\/weather\/new-york-ny/);
    await expect(page.locator(`a[href="${supportUrl}"]`)).toHaveCount(0);
  });

  for (const scale of [160, 200]) {
    test(`search and suggestions fit at 320px with ${scale}% text`, async ({ page, context }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      await context.grantPermissions([]);
      await page.goto('/');
      const main = page.getByRole('main');
      await expect(main.getByRole('alert')).toBeVisible();
      await page.addStyleTag({ content: `html { font-size: ${scale}% !important; }` });
      const input = page.getByTestId('location-search-input');
      await input.fill('Philadelphia');
      const city = main.getByText('Philadelphia', { exact: true });
      const forecast = main.getByText('Forecast', { exact: true });
      const submit = main.getByRole('button', { name: 'Search for weather' });
      await expect(city).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await city.scrollIntoViewIfNeeded();
      await expect(forecast).toBeInViewport({ ratio: 1 });
      // The entire city gets its own row when it cannot fit beside the badge.
      const name = (await city.boundingBox())!;
      expect(name.y + name.height).toBeLessThanOrEqual((await forecast.boundingBox())!.y);
      for (const part of [city, forecast, submit]) {
        expect(await part.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
      }
      const clear = main.getByRole('button', { name: 'Clear search' });
      const textEnd = await input.evaluate(el => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight));
      expect(textEnd).toBeLessThanOrEqual((await clear.boundingBox())!.x);
      await clear.click();
      await expect(input).toHaveValue('');
    });
  }

  for (const width of [320, 390, 1440]) {
    test(`suggestions leave the search actions usable at ${width}px`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 844 });
      await context.grantPermissions([]);
      await page.goto('/');
      await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
      const input = page.getByTestId('location-search-input');
      const submit = page.getByRole('button', { name: 'Search for weather' });
      await input.fill('New York');
      const suggestion = page.getByText('New York', { exact: true });
      await expect(suggestion).toBeVisible();
      const result = await suggestion.boundingBox();
      expect(result!.y + result!.height).toBeLessThan((await submit.boundingBox())!.y);
      const heading = page.getByRole('heading', { name: 'Find your forecast' });
      await heading.click();
      await expect(suggestion).toBeHidden();
      await input.click();
      await expect(suggestion).toBeVisible();
      await expect(page.getByRole('main').getByText('Forecast', { exact: true })).toBeVisible();
      await expect(suggestion.locator('..').getByText('NY', { exact: true })).toBeVisible();
      await input.press('Escape');
      await expect(suggestion).toBeHidden();
      await expect(input).toBeFocused();
      await heading.click();
      await input.click();
      await expect(suggestion).toBeVisible();
      await submit.click();
      await expect(page).toHaveURL(/\/weather\/new-york/);
    });
  }

  test('denied location leaves one error, location retry and city search available', async ({ page, context }) => {
    await context.grantPermissions([]);
    await page.goto('/');
    const error = page.getByRole('main').getByRole('alert');
    await expect(error).toBeVisible();
    await expect(error).toHaveCount(1);
    await expect(error).toContainText(/city or ZIP code/i);
    await expect(page.getByRole('button', { name: 'Use my location', exact: true })).toBeEnabled();
    await expect(page.getByRole('main').getByTestId('location-search-input')).toBeEnabled();
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    await expect(page.getByTestId('home-discovery').filter({ visible: true })).toHaveCount(0);

    await page.getByText('Explore weather tools and city forecasts', { exact: true }).click();
    const guides = page.getByRole('navigation', { name: 'Featured city weather pages' });
    await expect(guides.locator('a[href="/weather/dallas-tx"]')).toBeVisible();
    await expect(guides.locator('a[href="/weather/cleveland-oh"]')).toBeVisible();
    await expect(page.getByRole('link', { name: 'browse all US city climate guides' })).toHaveAttribute('href', '/weather');
  });

  test('city guides can be opened without JavaScript or a location', async ({ browser }) => {
    const page = await browser.newPage({ javaScriptEnabled: false });
    try {
      await page.goto('/');
      await page.getByText('Explore weather tools and city forecasts', { exact: true }).click();
      const guides = page.getByRole('navigation', { name: 'Featured city weather pages' });
      await expect(guides.locator('a[href="/weather/sacramento-ca"]')).toBeVisible();
    } finally {
      await page.close();
    }
  });

  test('initial HTML has concise search guidance without a large intro', async ({ request }) => {
    const response = await request.get('/');
    await expect(response).toBeOK();
    const html = await response.text();
    expect(html.includes('Search for a location')).toBe(true);
    expect(html.includes('Get started')).toBe(false);
    expect(html.includes('<footer')).toBe(false);
  });

  test('city search remains usable while retrying a denied location request', async ({ page }) => {
    await page.addInitScript(() => {
      let calls = 0;
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition: (_success: PositionCallback, error?: PositionErrorCallback) => {
            calls += 1;
            document.documentElement.dataset.locationRequests = String(calls);
            if (calls === 1) error?.({ code: 1, message: 'Denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
          },
        },
      });
    });
    await page.goto('/');
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Use my location', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-location-requests', '2');
    await expect(page.getByRole('button', { name: 'Waiting for location access' })).toBeVisible();
    await expect(page.getByRole('main').getByPlaceholder('Search for a location…')).toBeEnabled();
  });

  test('granted location loads weather and restores the normal footer', async ({ page, context }) => {
    await context.setGeolocation({ latitude: 40.7128, longitude: -74.006 });
    await context.grantPermissions(['geolocation']);
    await page.goto('/');
    await expect(page.getByTestId('temperature-value')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByTestId('home-discovery').filter({ visible: true })).toHaveCount(1);
  });

  test('returning visitors load their saved city without requesting location again', async ({ page }) => {
    await holdLocationRequest(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('bitweather_city', 'New York, US');
    });
    await page.goto('/');
    await expect(page.getByTestId('temperature-value')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-location-requests');
    await expect(page.getByRole('contentinfo')).toBeVisible();
  });

  test('the narrow first-visit screen stays compact with no footer', async ({ page }) => {
    await holdLocationRequest(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const supportLink = page.getByRole('link', { name: 'Support 16-Bit Weather', exact: true });
    await expect(supportLink).toBeVisible();
    await expect(supportLink).toHaveAttribute('href', supportUrl);
    await expect(supportLink).not.toBeInViewport();
    await expect(page.getByRole('main').getByPlaceholder('Search for a location…')).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Waiting for location access' })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('other pages retain their footer for new visitors', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('contentinfo')).toBeVisible();
    const tip = page.getByRole('main').getByRole('link', { name: 'Leave a tip', exact: true });
    await expect(tip).toBeVisible();
    await expect(tip).toHaveAttribute('href', supportUrl);
  });
});
