import { test, expect } from './fixtures';
import {
  setupStableApp,
  navigateToRadarPage,
  waitForRadarToLoad,
  stubRadarApis,
} from '../fixtures/utils';

// Keep first-visit checks one minute after the latest observation in stubRadarApis.
const freshRadarTime = (1718841600 + 60) * 1000;

test('forecast tile responses retain their own cache and referrer policies', async ({ request }) => {
  // An out-of-coverage tile exercises the real route without contacting IEM.
  const response = await request.get('/api/radar/tile/iem/hrrr::REFP-F0120-202612310300/3/0/0.png');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('max-age=3600');
  expect(response.headers()['referrer-policy']).toBe('no-referrer');
});

test.describe('Radar Map', () => {
  test.beforeEach(async ({ page }) => {
    await setupStableApp(page);
    await stubRadarApis(page);
  });

  for (const first of ['wheel', 'drag']) {
    test(`accepts ${first} immediately without clicking a zoom control`, async ({ page }) => {
      await page.goto('/radar');
      await waitForRadarToLoad(page);
      const params = () => new URL(page.url()).searchParams;
      await expect.poll(() => params().get('zoom')).toBeTruthy();
      await page.mouse.move(420, 285);
      if (first === 'wheel') {
        const zoom = Number(params().get('zoom'));
        await page.mouse.wheel(0, -120);
        await expect.poll(() => Number(params().get('zoom'))).toBeGreaterThan(zoom);
        await page.mouse.wheel(0, 120);
        await expect.poll(() => Number(params().get('zoom'))).toBeCloseTo(zoom, 1);
      } else {
        const center = params().get('center');
        await page.mouse.down();
        await page.mouse.move(540, 300, { steps: 10 });
        await page.mouse.up();
        await expect.poll(() => params().get('center')).not.toBe(center);
      }
    });
  }

  test('radar map controls and overlay toggles are visible', async ({ page }) => {
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);
    
    await expect(page.getByTestId('radar-player-dock').getByText(/Source:\s*RainViewer/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Play|Pause)$/i })).toBeVisible();
    await page.getByRole('button', { name: /LAYERS/i }).click();
    await expect(page.getByRole('checkbox', { name: /NWS Alerts at location/i })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /SPC Outlook/i })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Storm Reports/i })).toBeVisible();
    await expect(
      page.getByRole('dialog').getByText('Snow uses a separate RainViewer color scale.'),
    ).toBeVisible();
  });

  test('international location uses RainViewer provider', async ({ page }) => {
    await setupStableApp(page, {
      cityName: 'Edmonton',
      country: 'CA',
      lat: 53.5461,
      lon: -113.4938,
    });
    await stubRadarApis(page);
    await navigateToRadarPage(page, 'Edmonton, CA');
    await waitForRadarToLoad(page);

    await expect(page.getByTestId('radar-player-dock').getByText(/Source:\s*RainViewer/i)).toBeVisible();
  });

  test('radar map fills the viewport below the page header', async ({ page }) => {
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);

    await expect(page.getByTestId('radar-top-bar')).toBeVisible();

    const viewportHeight = await page.evaluate(() => window.innerHeight);
    const containerHeight = await page.locator('[data-radar-container]').evaluate(
      (element) => element.getBoundingClientRect().height
    );
    const mapHeight = await page.locator('[data-radar-container] .ol-viewport').evaluate(
      (element) => element.getBoundingClientRect().height
    );

    // Full-viewport radar shell — map should dominate the screen (controls float over it).
    expect(containerHeight).toBeGreaterThan(viewportHeight * 0.92);
    expect(mapHeight).toBeGreaterThan(viewportHeight * 0.55);
  });

  test('radar player dock and presets float over the map', async ({ page }) => {
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);

    await expect(page.getByTestId('radar-player-dock')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Radar$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Severe$/i })).toBeVisible();
  });

  test('phone radar keeps playback visible and folds secondary controls into a keyboard-accessible drawer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(freshRadarTime);
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);

    const player = page.getByTestId('radar-player-dock');
    const controls = page.getByRole('button', { name: 'Controls', exact: true });
    await expect(page.getByTestId('radar-top-bar')).toBeVisible();
    await expect(player.locator('time')).toBeVisible();
    await expect(player.getByRole('button', { name: 'Latest', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(player.getByText('Tap Play to animate')).toBeVisible();
    await player.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(player.getByText('Tap Play to animate')).toHaveCount(0);
    await player.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('slider', { name: 'Radar timeline' })).toBeVisible();
    await expect(player.getByText(/Past observations, not a forecast/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Severe', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy link', exact: true })).toHaveCount(0);
    await expect(controls).toHaveAttribute('aria-expanded', 'false');
    const dockHeight = await player.evaluate((element) => element.getBoundingClientRect().height);
    expect(dockHeight).toBeLessThanOrEqual(136);
    for (const action of ['Play', 'Latest', 'Controls']) {
      const button = player.getByRole('button', { name: action, exact: true });
      expect(await button.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }

    await controls.focus();
    await controls.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Radar controls' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await dialog.getByRole('button', { name: 'Severe', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Severe', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: '2x speed' }).click();
    await expect(dialog.getByRole('button', { name: '2x speed' })).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: /NWS Alerts at location/ })).toBeChecked();
    await expect(dialog.getByText(/not a forecast or a rain arrival estimate/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(controls).toBeFocused();
    await expect(controls).toHaveAttribute('aria-expanded', 'false');
  });

  test('shows the mobile playback hint only once and keeps Latest selected after it expires', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.clock.install({ time: freshRadarTime });
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);
    const player = page.getByTestId('radar-player-dock');
    const play = player.getByRole('button', { name: 'Play', exact: true });
    const hint = player.getByText('Tap Play to animate');
    await expect(hint).toBeVisible();
    await expect(play).toHaveAccessibleDescription('Tap Play to animate');
    await expect(player.getByTestId('radar-now-marker')).toHaveCount(0);
    const position = await player.getByRole('slider').inputValue();
    await page.clock.fastForward(8000);
    await expect(hint).toBeHidden();
    await expect(play).toBeVisible();
    await expect(player.getByRole('slider')).toHaveValue(position);
    await expect(player.getByRole('button', { name: 'Latest' })).toHaveAttribute('aria-pressed', 'true');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRadarToLoad(page);
    await expect(play).toBeVisible();
    await expect(hint).toHaveCount(0);
  });

  test('does not show the playback hint over a delayed observation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(freshRadarTime + 30 * 60_000);
    await navigateToRadarPage(page);
    await expect(page.getByTestId('radar-frame-status')).toHaveText('Delayed · 31m ago');
    await expect(page.getByText('Tap Play to animate')).toHaveCount(0);
    await expect(page.getByText('Latest (delayed)')).toBeVisible();
  });

  test('reduced motion starts radar animation paused', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);

    await expect(page.getByRole('button', { name: /^Play$/i })).toBeVisible();
  });

  test('radar honors shareable URL layer and frame params', async ({ page }) => {
    await page.goto('/radar?location=Chicago&layers=precip,spc&frame=5&zoom=8');
    await waitForRadarToLoad(page);

    await page.getByRole('button', { name: /LAYERS/i }).click();
    await expect(page.getByRole('checkbox', { name: /SPC Outlook/i })).toBeChecked();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByRole('slider', { name: /Radar timeline/i })).toHaveValue('5');
    await expect(page).toHaveURL(/layers=precip(?:%2C|,)?spc/);
    await expect(page).toHaveURL(/(?:^|[?&])frame=5(?:&|$)/);
    await expect(page).toHaveURL(/(?:^|[?&])zoom=8(?:&|$)/);
  });

  test('opens a warning radar link that only contains coordinates', async ({ page }) => {
    const metadataRequestPromise = page.waitForRequest((request) =>
      request.url().includes('/api/radar/metadata'));
    await page.goto('/radar?lat=39.8000&lon=-105.0000');
    await waitForRadarToLoad(page);
    const metadataUrl = new URL((await metadataRequestPromise).url());

    expect(metadataUrl.searchParams.get('lat')).toBe('39.8');
    expect(metadataUrl.searchParams.get('lon')).toBe('-105');
    await expect(page.getByTestId('radar-top-bar')).toContainText('39.8000, -105.0000');
    await expect(page.locator('[data-radar-container] .ol-viewport')).toBeVisible();
  });

  test('uses Latest terminology and exposes one supported radar palette', async ({ page }) => {
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);

    await page.getByRole('button', { name: /^Latest$/i }).click();
    await expect(page.getByText(/^Live$/i)).toHaveCount(0);
    await expect(page.getByRole('slider', { name: /Radar timeline/i })).toHaveAttribute(
      'aria-valuetext',
      /(?:\d+h(?: \d+m)?|\d+m) ago/,
    );
    await expect(page.getByRole('button', { name: /^Latest$/i })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('slider', { name: /Radar timeline/i }).fill('5');
    await expect(page.getByTestId('radar-player-dock').getByText(/^Now$/i)).toHaveCount(0);
    await page.getByRole('button', { name: /LAYERS/i }).click();
    await expect(page.getByText(/Universal Blue/i)).toBeVisible();
    await expect(page.getByLabel('Radar color scheme')).toHaveCount(0);
  });

  test('keeps zoom and attribution controls clear of floating HUD across mobile, breakpoint, and desktop widths', async ({ page }) => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 1119, height: 800 },
      { width: 1120, height: 800 },
      { width: 1183, height: 800 },
      { width: 1184, height: 800 },
      { width: 1440, height: 900 },
    ];

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await navigateToRadarPage(page);
    await waitForRadarToLoad(page);
    await expect(page.getByTestId('radar-top-bar')).toBeVisible();
    await expect(page.getByTestId('radar-player-dock')).toBeVisible();
    await expect(page.locator('.ol-zoom-in:visible, [data-globe-controls] [aria-label="Zoom in"]')).toBeVisible();
    await expect(page.locator('.ol-zoom-out:visible, [data-globe-controls] [aria-label="Zoom out"]')).toBeVisible();
    await expect(page.locator('.ol-attribution')).toBeVisible();

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);

      await expect.poll(async () => page.evaluate(() => {
        const topBar = document.querySelector('[data-testid="radar-top-bar"] > div > div')?.getBoundingClientRect();
        const zoomIn = (document.querySelector('[data-globe-controls] [aria-label="Zoom in"]') ?? document.querySelector('.ol-zoom-in'))?.getBoundingClientRect();
        const zoomOut = (document.querySelector('[data-globe-controls] [aria-label="Zoom out"]') ?? document.querySelector('.ol-zoom-out'))?.getBoundingClientRect();
        const attr = document.querySelector('.ol-attribution')?.getBoundingClientRect();
        const dock = document.querySelector('[data-testid="radar-player-dock"]')?.getBoundingClientRect();
        const presetBar = document.querySelector('[data-testid="radar-preset-bar"]')?.getBoundingClientRect();
        if (!topBar || !zoomIn || !zoomOut || !attr || !dock) return { ready: false };
        const intersects = (a: DOMRect, b: DOMRect) =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        return {
          ready: true,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0,
          zoomSized: zoomIn.width >= 44 && zoomIn.height >= 44 && zoomOut.width >= 44 && zoomOut.height >= 44,
          zoomClearsTopBar: !intersects(zoomIn, topBar) && !intersects(zoomOut, topBar),
          zoomClearsDock: !intersects(zoomIn, dock) && !intersects(zoomOut, dock),
          attrClearsZoom: !intersects(attr, zoomIn) && !intersects(attr, zoomOut),
          attrClearsDock: attr.bottom <= dock.top,
          attrClearsPresetBar: !presetBar || !intersects(attr, presetBar),
        };
      })).toEqual({
        ready: true,
        overflow: true,
        zoomSized: true,
        zoomClearsTopBar: true,
        zoomClearsDock: true,
        attrClearsZoom: true,
        attrClearsDock: true,
        attrClearsPresetBar: true,
      });
    }
  });

  test('autoplay reports a skipped frame without waiting for its last tile', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(freshRadarTime);
    const gate = Promise.withResolvers<void>();
    let held = false;
    // The first observation in the 13-frame fixture is two hours before Latest.
    await page.route('**/api/radar/tile/**', async route => {
      if (!held && route.request().url().includes('/1718834400/')) {
        held = true;
        await gate.promise;
      }
      await route.fallback();
    });
    try {
      await page.goto('/radar?lat=40.7&lon=-74&layers=precip');
      await waitForRadarToLoad(page);
      const dock = page.getByTestId('radar-player-dock');
      await dock.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(dock.getByTestId('radar-frame-status')).toContainText('Buffering');
      const notice = page.getByText('Skipped frame 1 · Imagery delayed');
      await expect(notice).toBeInViewport({ ratio: 1 });
      expect(held).toBe(true);
      await expect(dock).not.toContainText('Frame 1 / 13');
      await dock.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(notice).toBeHidden();
    } finally {
      gate.resolve();
    }
  });

  test('Play preloads the next forecast from an already loaded frame', async ({ page }) => {
    await stubRadarApis(page, { forecast: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: freshRadarTime });
    const requests: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/tile/iem/')) requests.push(request.url());
    });
    await page.goto('/radar?lat=40.7&lon=-74&layers=precip&frame=13&zoom=10');
    const dock = page.getByTestId('radar-player-dock');
    await expect(dock).toContainText('Frame 14 / 16');
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    await expect(dock.getByTestId('radar-frame-status')).toContainText('Forecast');
    // Freeze playback so advancing to frame 15 cannot satisfy the assertion.
    await page.clock.pauseAt(freshRadarTime + 60_000);
    const nextTiles = () => requests.filter(url => url.includes('F0030-'));
    expect(nextTiles()).toHaveLength(0);
    expect(requests.every(url => url.includes('/10/'))).toBe(true);
    await dock.getByRole('button', { name: 'Play', exact: true }).press('Enter');
    await expect.poll(() => nextTiles().length, { timeout: 3000 }).toBeGreaterThan(0);
    await expect(dock).toContainText('Frame 14 / 16');
    expect(nextTiles().every(url => url.includes('/8/'))).toBe(true);
    expect(nextTiles().length).toBeLessThanOrEqual(4);
    expect(new Set(nextTiles()).size).toBe(nextTiles().length);
    expect(requests.some(url => url.includes('F0045-'))).toBe(false);
  });

  test('loads just one forecast ahead and keeps the offset readable across a skip', async ({ page }) => {
    await stubRadarApis(page, { forecast: true });
    await page.setViewportSize({ width: 320, height: 740 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(freshRadarTime);
    const gate = Promise.withResolvers<void>();
    const requests: string[] = [];
    await page.route('**/api/radar/tile/iem/**', async route => {
      const url = route.request().url();
      // Hold one current tile and the next frame so the changeover is observable.
      const hold = !requests.length || url.includes('F0030-');
      requests.push(url);
      if (hold) await gate.promise;
      await route.fallback();
    });
    try {
      await page.goto('/radar?lat=40.7&lon=-74&layers=precip&zoom=10');
      const dock = page.getByTestId('radar-player-dock');
      await expect(dock).toContainText('Frame 13 / 16');
      expect(requests).toHaveLength(0);
      await dock.getByRole('button', { name: 'Play', exact: true }).click();
      const status = dock.getByTestId('radar-frame-status');
      await expect(status).toContainText('Buffering');
      await expect(dock).toContainText('Frame 14 / 16');
      expect(requests.some(url => url.includes('F0030-'))).toBe(true);
      expect(requests.every(url => url.includes('/8/'))).toBe(true);
      expect(requests.some(url => url.includes('F0045-'))).toBe(false);
      const offset = status.locator('span').last();
      const color = await dock.evaluate(el => getComputedStyle(el).color);
      await expect(offset).toHaveCSS('color', color);
      await expect(page.getByText('Skipped frame 14 · Imagery delayed')).toBeVisible();
      await expect(dock).toContainText('Frame 15 / 16');
      await expect(offset).toHaveCSS('color', color);
      await dock.getByRole('button', { name: 'Pause', exact: true }).click();
      gate.resolve();
      await expect.poll(() => requests.some(url => url.includes('F0030-') && url.includes('/10/'))).toBe(true);
      await expect(status).toContainText('Forecast');
      expect(requests.some(url => url.includes('F0045-'))).toBe(false);
    } finally {
      gate.resolve();
    }
  });

  test('shows Loading while slow scrubbed tiles are in flight and clears once resolved', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 740 });
    await page.clock.setFixedTime(freshRadarTime);
    let releaseSlowTiles!: () => void;
    const slowTileGate = new Promise<void>((resolve) => { releaseSlowTiles = resolve; });
    let markSlowTileSeen!: () => void;
    const slowTileSeen = new Promise<void>((resolve) => { markSlowTileSeen = resolve; });

    await page.route('**/api/radar/tile/**', async (route) => {
      if (route.request().url().includes('/1718838000/')) {
        markSlowTileSeen();
        await slowTileGate;
      }
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
      });
    });

    await page.goto('/radar?lat=40.7&lon=-74&layers=precip');
    await waitForRadarToLoad(page);

    // Frame index 6 corresponds to epoch 1718838000 in stubRadarApis.
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('6');
    await slowTileSeen;
    const status = page.getByTestId('radar-frame-status');
    await expect(status).toContainText(/^Loading ·/);
    const dock = page.getByTestId('radar-player-dock');
    await expect(status).toBeInViewport({ ratio: 1 });
    await expect(status).toHaveCSS('font-weight', '700');
    expect(await status.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
    expect(await dock.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    const latest = dock.getByRole('button', { name: 'Latest', exact: true });
    await expect(latest).toBeInViewport({ ratio: 1 });
    const whileLoading = await latest.boundingBox();

    releaseSlowTiles();
    await expect(status).not.toContainText(/Loading/);
    expect(await latest.boundingBox()).toEqual(whileLoading);
  });

  test('distinguishes fresh Latest, 30-minute Delayed boundary, and Forecast timestamps', async ({ page }) => {
    const fixedNowMs = Date.UTC(2026, 11, 7, 19, 30, 0);
    await page.clock.install({ time: fixedNowMs });
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const buildMetadata = (latestAgeMinutes: number, includeForecast = false) => {
      const latestMs = fixedNowMs - latestAgeMinutes * 60_000;
      const frames = Array.from({ length: 4 }, (_, i) => {
        const ts = latestMs - (3 - i) * 600_000;
        return {
          timestamp: ts,
          isoTime: new Date(ts).toISOString(),
          epochSeconds: Math.floor(ts / 1000),
          offsetMinutes: i === 3 ? 0 : -((3 - i) * 10),
          isLive: i === 3,
          tilePath: `/v2/radar/${Math.floor(ts / 1000)}`,
        };
      });
      if (includeForecast) {
        const fcTs = latestMs + 20 * 60_000;
        frames.push({
          timestamp: fcTs,
          isoTime: new Date(fcTs).toISOString(),
          epochSeconds: Math.floor(fcTs / 1000),
          offsetMinutes: 20,
          isLive: false,
          isForecast: true,
          tilePath: `/v2/radar/${Math.floor(fcTs / 1000)}`,
        } as typeof frames[number]);
      }
      return {
        location: { lat: 40.7128, lon: -74.006 },
        generatedAt: new Date(latestMs).toISOString(),
        selectedProvider: {
          id: 'rainviewer', displayName: 'RainViewer Radar', shortName: 'RainViewer',
          coverage: 'global', protocol: 'xyz', attribution: 'RainViewer',
          refreshIntervalSeconds: 300, frameStepMinutes: 10, pastMinutes: 30,
          supportsAnimation: true, qualityTier: 'community', notes: [],
        },
        forecastProvider: includeForecast ? {
          id: 'iem-hrrr', displayName: 'NOAA HRRR Future Radar',
          attribution: 'NOAA HRRR via IEM', modelInitUtc: new Date(fixedNowMs).toISOString(),
        } : undefined,
        frames,
        refreshIntervalSeconds: 300,
        legend: [],
        selectionReason: 'Fixed-clock test fixture.',
        coverageRegion: 'us',
        rainviewer: {
          host: 'https://tilecache.rainviewer.com',
          generated: Math.floor(latestMs / 1000),
          version: '2.0', colorScheme: 2, smooth: true, snow: true, tileSize: 512,
        },
      };
    };

    let currentAge = 29;
    let includeForecast = false;
    await page.route('**/api/radar/metadata**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMetadata(currentAge, includeForecast)),
    }));

    // 29m old -> still Latest
    await page.goto('/radar?lat=40.7128&lon=-74.006&layers=precip');
    await waitForRadarToLoad(page);
    await expect(page.getByTestId('radar-frame-status')).toHaveText('Latest · 29m ago');

    // 30m old -> Delayed boundary
    currentAge = 30;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRadarToLoad(page);
    await expect(page.getByTestId('radar-frame-status')).toHaveText('Delayed · 30m ago');
    await expect(page.getByTestId('radar-player-dock')).toContainText('Latest (delayed)');

    // Forecast frame -> Forecast · +20m
    currentAge = 10;
    includeForecast = true;
    const flashRequests: string[] = [];
    await page.route('**/api/radar/flashes**', route => {
      const end = new URL(route.request().url()).searchParams.get('end')!;
      flashRequests.push(end);
      return route.fulfill({ json: { through: Number(end), status: 'complete', flashes: [[Number(end), -74, 40.71]] } });
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRadarToLoad(page);
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Lightning flashes' }).check();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('.radar-flashes canvas')).toBeVisible();
    await page.getByRole('slider', { name: 'Radar timeline' }).fill('4');
    await expect(page.getByTestId('radar-frame-status')).toHaveText('Forecast · +20m');
    const dock = page.getByTestId('radar-player-dock');
    await expect(dock.getByText(/^Observed /)).toBeVisible();
    await expect(dock.getByText('Forecast', { exact: true })).toBeVisible();
    await expect(dock.getByTestId('radar-now-marker')).toBeVisible();
    await expect(dock.getByText('Tap Play to animate')).toHaveCount(0);
    await expect(page.locator('.radar-flashes')).toHaveCount(0);
    await expect(page.getByText(/Observations hidden during forecast/)).toBeVisible();
    expect(flashRequests).toEqual([String(fixedNowMs - 10 * 60000)]);

    await expect(dock.getByText(/Past observations and forecast/)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(dock.getByRole('link', { name: 'RainViewer' })).toBeVisible();
    await expect(dock.getByText(/Future: NOAA HRRR via IEM/)).toBeVisible();
    await expect(dock.getByTestId('radar-frame-status')).toHaveText('Forecast · +20m');
    expect(await dock.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(136);
  });
});
