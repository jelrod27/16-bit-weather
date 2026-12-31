/**
 * E2E spec for /aviation live tracker + demoted detail console.
 */

import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import type { FlightLookupResponse } from '@/app/api/aviation/flight-lookup/route';

const SAMPLE_FLIGHT_LOOKUP = {
  success: true,
  data: {
    flightNumber: 'AA123',
    airline: { name: 'American Airlines', iata: 'AA', icao: 'AAL' },
    departure: {
      icao: 'KLAX', iata: 'LAX', name: 'Los Angeles International',
      city: 'Los Angeles', lat: 33.94, lon: -118.41,
    },
    arrival: {
      icao: 'KJFK', iata: 'JFK', name: 'John F. Kennedy International',
      city: 'New York', lat: 40.64, lon: -73.78,
    },
    status: 'scheduled',
    mock: true,
    source: 'mock',
  },
} satisfies FlightLookupResponse;

async function openDetailConsole(page: Page): Promise<void> {
  // This request starts in AviationPageInner's effect, after hydration. A
  // server-rendered disclosure can be visible before its click handler exists.
  const alertsLoaded = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/aviation/alerts' && response.ok(),
  );
  await page.goto('/aviation', { waitUntil: 'domcontentloaded' });
  await alertsLoaded;

  const detailButton = page.getByRole('button', { name: /detail console/i });
  await detailButton.click();
  await expect(detailButton).toHaveAttribute('aria-expanded', 'true');
}

const SAMPLE_ALERTS = {
  alerts: [
    {
      id: 'sigmet-1',
      type: 'SIGMET',
      severity: 'severe',
      hazard: 'TURB',
      region: 'CONUS-CENTRAL',
      validFrom: '2026-05-07T12:00:00Z',
      validTo: '2026-05-07T18:00:00Z',
      text: 'Severe turbulence FL280-FL400 over central plains.',
    },
    {
      id: 'airmet-1',
      type: 'AIRMET',
      severity: 'moderate',
      hazard: 'TURB',
      region: 'CONUS-WEST',
      validFrom: '2026-05-07T10:00:00Z',
      validTo: '2026-05-07T16:00:00Z',
      text: 'Moderate turbulence below FL180.',
    },
  ],
};

const SAMPLE_PIREPS = {
  success: true,
  data: {
    pireps: [
      {
        id: 'pirep-1',
        receiptTime: '2026-05-07T14:30:00Z',
        observationTime: '2026-05-07T14:25:00Z',
        aircraftRef: 'B738',
        latitude: 40.0,
        longitude: -100.0,
        altitudeFt: 35000,
        turbulenceType: 'CAT',
        turbulenceIntensity: 'MOD',
        turbulenceBaseFt: 33000,
        turbulenceTopFt: 37000,
        icingType: null,
        icingIntensity: null,
        icingBaseFt: null,
        icingTopFt: null,
        tempC: -50,
        windDir: 270,
        windSpeedKt: 80,
        reportType: 'PIREP',
        rawText: 'B738 /OV BOI /TM 1425 /FL350 /TP B738 /TB MOD CAT',
      },
    ],
    fetchedAt: '2026-05-07T14:30:00Z',
  },
};

const SAMPLE_TURBULENCE = {
  success: true,
  data: {
    polygons: [
      {
        id: 'gairmet-0-0',
        coordinates: [[
          [-110, 35],
          [-95, 35],
          [-95, 45],
          [-110, 45],
          [-110, 35],
        ]],
        severity: 'moderate',
        rawSeverity: 'MOD',
        hazard: 'TURB',
        forecastHour: 0,
        validFrom: '2026-05-07T12:00:00Z',
        validTo: '2026-05-07T15:00:00Z',
        topFt: 35000,
        baseFt: 18000,
      },
    ],
    fetchedAt: '2026-05-07T14:30:00Z',
    source: 'NOAA AWC G-AIRMET',
    coverage: 'CONUS+AK+HI',
  },
};

const SAMPLE_AIRCRAFT = {
  aircraft: [
    {
      icao24: 'a12a7b',
      callsign: 'UAL2096',
      registration: 'N17401',
      typeCode: 'B39M',
      lat: 34.25,
      lon: -118.89,
      altitudeFt: 14000,
      onGround: false,
      groundSpeedKt: 340,
      trackDeg: 140,
      verticalRateFpm: -2000,
      squawk: '3276',
      seenSec: 0.2,
      source: 'adsb.lol',
    },
  ],
  source: 'adsb.lol',
  degraded: false,
  count: 1,
  fetchedAt: Date.now(),
  radiusNm: 100,
};

test.describe('/aviation', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/aviation/airport-misery**', (route) =>
      route.fulfill({ json: { airports: [], fetchedAt: new Date().toISOString() } }),
    );
    await page.route('**/api/aviation/alerts**', (route) =>
      route.fulfill({ status: 200, body: JSON.stringify(SAMPLE_ALERTS) }),
    );
    await page.route('**/api/aviation/pireps**', (route) =>
      route.fulfill({ status: 200, body: JSON.stringify(SAMPLE_PIREPS) }),
    );
    await page.route('**/api/aviation/turbulence**', (route) =>
      route.fulfill({ status: 200, body: JSON.stringify(SAMPLE_TURBULENCE) }),
    );
    await page.route('**/api/aviation/aircraft/callsign**', (route) =>
      route.fulfill({ status: 200, body: JSON.stringify(SAMPLE_AIRCRAFT) }),
    );
    await page.route(/\/api\/aviation\/aircraft\?/, (route) =>
      route.fulfill({ status: 200, body: JSON.stringify(SAMPLE_AIRCRAFT) }),
    );
    await page.route('**/api/aviation/aircraft/route**', (route) =>
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          callsign: 'UAL2096',
          origin: 'LAX',
          destination: 'DEN',
          airportCodes: 'KLAX-KDEN',
          source: 'standing-data',
          originAirport: {
            icao: 'KLAX',
            iata: 'LAX',
            name: 'Los Angeles International',
            lat: 33.94,
            lon: -118.41,
          },
          destinationAirport: {
            icao: 'KDEN',
            iata: 'DEN',
            name: 'Denver International',
            lat: 39.86,
            lon: -104.67,
          },
        }),
      }),
    );
    await page.route('**/api/aviation/aircraft/timing**', route => route.fulfill({ json: null }));
    await page.route('**/api/aviation/aircraft/photo**', (route) =>
      route.fulfill({ status: 200, body: JSON.stringify({ photos: [] }) }),
    );
    await page.route('**/api/aviation/flight-brief**', (route) =>
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          level: 'low',
          summary: 'Low weather concern for this route based on current METAR and advisories.',
          score: 0,
          origin: { iata: 'LAX', icao: 'KLAX', category: 'VFR', metar: null },
          destination: { iata: 'DEN', icao: 'KDEN', category: 'VFR', metar: null },
          drivers: [{ id: 'clear', title: 'No major weather drivers flagged', detail: 'VFR' }],
          hazards: [],
          validUntil: new Date().toISOString(),
          disclaimer: 'Educational weather context only',
        }),
      }),
    );
    await page.route('https://tile.openstreetmap.org/**', route => route.abort());
    // Soften glyph latency; keep a single Carto tile path open for the CSP probe.
    await page.route('**/tiles.openfreemap.org/**', (route) => route.abort());
    await page.route('**/basemaps.cartocdn.com/**', async (route) => {
      if (route.request().url().includes('/rastertiles/voyager/1/0/0.png')) {
        await route.continue();
        return;
      }
      await route.abort();
    });
  });

  test('renders live tracker hero, map, and search', async ({ page }) => {
    await page.goto('/aviation', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: /LIVE FLIGHT TRACKER/i }).first()).toBeVisible();
    // Scope to first match — hydration/strict-mode can briefly expose duplicate nodes locally.
    await expect(page.getByTestId('aircraft-search').first()).toBeVisible();
    await expect(page.getByTestId('live-aircraft-map').first()).toBeVisible({ timeout: 30000 });
    // CSP must allow Carto Voyager tiles (same host family as radar basemap).
    await expect
      .poll(async () => {
        return page.evaluate(async () => {
          try {
            const res = await fetch(
              'https://a.basemaps.cartocdn.com/rastertiles/voyager/1/0/0.png',
              { method: 'GET', cache: 'no-store' },
            );
            return res.ok;
          } catch {
            return false;
          }
        });
      }, { timeout: 15000 })
      .toBe(true);
    await expect(page.getByTestId('aircraft-count-chip').first()).toBeVisible();
    await expect(page.getByTestId('flight-weather-brief').first()).toBeVisible();
  });

  test('selects a flight from the feed and resolves a public flight number', async ({ page }) => {
    await page.goto('/aviation', { waitUntil: 'domcontentloaded' });
    const flights = page.getByRole('region', { name: 'Area flights' });
    await flights.getByRole('button', { name: /UAL2096.*United Airlines/ }).click();
    const panel = page.getByTestId('aircraft-selection-panel');
    await expect(panel.getByRole('heading', { name: 'United Airlines' })).toBeVisible();
    await panel.getByRole('button', { name: 'Close selection' }).click();
    await page.getByTestId('aircraft-search-input').fill('UA 2096');
    const request = page.waitForRequest('**/api/aviation/aircraft/callsign?q=UAL2096');
    await page.getByTestId('aircraft-search-submit').click();
    await request;
    await expect(panel.getByText('UAL2096')).toBeVisible();
  });

  test('centers an unknown operator without letting the label hide the marker', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const json = { ...SAMPLE_AIRCRAFT, aircraft: [{ ...SAMPLE_AIRCRAFT.aircraft[0], callsign: 'ZZZ123' }] };
    await page.route('**/api/aviation/aircraft/callsign**', route => route.fulfill({ json }));
    await page.route(/\/api\/aviation\/aircraft\?/, route => route.fulfill({ json }));
    await page.route('**/api/aviation/aircraft/route**', route => route.fulfill({ json: {} }));
    await page.goto('/aviation?flight=ZZZ123', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('aircraft-selection-panel').getByRole('heading')).toHaveText('ZZZ123');
    const map = page.getByTestId('live-aircraft-map');
    await expect(async () => {
      await map.locator('canvas').hover({ timeout: 2000 });
      await expect(map.locator('.maplibregl-popup')).toHaveText('ZZZ123', { timeout: 500 });
    }).toPass({ timeout: 12000 });
  });

  test('links the credited photo and falls back to the small thumbnail if the large image fails', async ({ page }) => {
    const link = 'https://www.planespotters.net/photo/1/test-plane?utm_source=api';
    const small = 'https://t.plnspttrs.net/01/aircraft_t.jpg';
    const large = 'https://t.plnspttrs.net/01/aircraft_280.jpg';
    await page.route('**/api/aviation/aircraft/photo?hex=a12a7b', route => route.fulfill({
      json: { photos: [{
        photographer: 'Test Photographer', link,
        thumbnail: { src: small }, thumbnail_large: { src: large },
      }] },
    }));
    await page.route(large, route => route.fulfill({ status: 404 }));
    await page.route(small, route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"></svg>',
    }));
    const failedLarge = page.waitForResponse(large);
    await page.goto('/aviation?flight=UAL2096', { waitUntil: 'domcontentloaded' });
    expect((await failedLarge).status()).toBe(404);
    const panel = page.getByTestId('aircraft-selection-panel');
    const source = panel.getByRole('link', { name: /© Test Photographer/ });
    await expect(source).toHaveAttribute('href', link);
    const image = source.getByRole('img', { name: 'Aircraft N17401' });
    await expect(image).toHaveAttribute('src', small);
    await expect(image).toHaveJSProperty('naturalWidth', 200);
    await image.dispatchEvent('error');
    await expect(image).toHaveCount(0);
    await expect(panel.getByText(/No current public filing/)).toBeVisible();
  });

  test('tries only the same airline and type after a miss and identifies the substitute photo', async ({ page }) => {
    const selected = SAMPLE_AIRCRAFT.aircraft[0];
    const aircraft = [
      selected,
      { ...selected, callsign: 'DAL101', registration: 'N101', icao24: 'aa0111' },
      { ...selected, callsign: 'UAL102', registration: 'N102', icao24: 'aa0222', typeCode: 'B38M' },
      { ...selected, callsign: 'UAL103', registration: 'N103', icao24: 'aa0333' },
      { ...selected, callsign: 'UAL104', registration: 'N104', icao24: 'aa0444' },
    ];
    await page.route(/\/api\/aviation\/aircraft\?/, route => route.fulfill({
      json: { ...SAMPLE_AIRCRAFT, aircraft, count: aircraft.length },
    }));
    const lookups: string[] = [];
    const src = 'https://t.plnspttrs.net/01/fleet_t.jpg';
    const link = 'https://www.planespotters.net/photo/2/example';
    await page.route('**/api/aviation/aircraft/photo**', route => {
      const hex = new URL(route.request().url()).searchParams.get('hex') ?? '';
      lookups.push(hex);
      return route.fulfill({ json: { photos: hex === 'aa0444'
        ? [{ thumbnail: { src }, link, photographer: 'Fleet Photographer' }] : [] } });
    });
    await page.route(src, route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"></svg>',
    }));
    await page.goto('/aviation', { waitUntil: 'domcontentloaded' });
    await page.getByRole('region', { name: 'Area flights' }).getByRole('button', { name: /UAL2096/ }).click();
    const panel = page.getByTestId('aircraft-selection-panel');
    const example = panel.getByRole('link', { name: /© Fleet Photographer/ });
    await expect(example).toHaveAttribute('href', link);
    await expect(example.getByText('Fleet example · United Airlines B39M')).toBeVisible();
    await expect(example.getByRole('img')).toHaveJSProperty('naturalWidth', 200);
    await expect(example.getByRole('img')).not.toHaveAttribute('alt', /N17401/);
    expect(lookups).toEqual(['a12a7b', 'aa0333', 'aa0444']);
  });

  test('shows progress and automatic schedule comparisons even if there is no route geometry', async ({ page }) => {
    const now = Date.now();
    const stamp = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
    let checks = 0;
    await page.route('**/api/aviation/aircraft/timing?callsign=UAL2096*', route => {
      checks++;
      const requested = new URL(route.request().url()).searchParams.get('schedule') === '1';
      return route.fulfill({ json: {
        origin: 'KLAX', destination: 'KSJC', departed: stamp(-75), estimatedArrival: stamp(45), fetchedAt: stamp(0),
        departureTimeZone: 'America/Los_Angeles', arrivalTimeZone: 'America/Los_Angeles',
        canCheckSchedule: true, schedule: requested ? { provider: 'oag', departure: stamp(-95), arrival: stamp(50) } : undefined,
        destinationAirport: { icao: 'KSJC', iata: '', name: 'San Jose International', lat: 37.36, lon: -121.93 },
      } });
    });
    await page.goto('/aviation?flight=UAL2096', { waitUntil: 'domcontentloaded' });
    const panel = page.getByTestId('aircraft-selection-panel');
    await expect(panel.locator('time[title="America/Los_Angeles"]')).toHaveCount(4);
    await expect(panel.getByRole('button', { name: /schedule/i })).toHaveCount(0);
    await expect(panel.getByText('20 min late')).toBeVisible();
    await expect(panel.getByText('5 min early')).toBeVisible();
    await expect(panel.getByRole('link', { name: 'OAG schedule' })).toBeVisible();
    await expect(panel.getByText('1h 15m')).toBeVisible();
    await expect(panel.getByText('45m')).toBeVisible();
    await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '62');
    await expect(panel.getByText(/Destination KSJC/)).toBeVisible();
    await expect(panel.getByText('San Jose International')).toBeVisible();
    await expect(page.getByText('Estimated direct route')).toBeVisible();
    await expect(panel.getByText(/No route published/)).toBeVisible();
    await page.setViewportSize({ width: 375, height: 844 });
    await expect(panel.getByText('Est. arrival')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(checks).toBe(2);
  });

  test('includes the live countdown in an active flight-number lookup', async ({ page }) => {
    const now = Date.now();
    await page.route('**/api/aviation/flight-lookup**', route => route.fulfill({ json: {
      success: true, data: {
        ...SAMPLE_FLIGHT_LOOKUP.data, source: 'freeflightmap', mock: false, status: 'active',
        departureTimeZone: 'America/Los_Angeles', arrivalTimeZone: 'America/New_York',
        departed: new Date(now - 60 * 60_000).toISOString(), estimatedArrival: new Date(now + 120 * 60_000).toISOString(),
      },
    } satisfies FlightLookupResponse }));
    await openDetailConsole(page);
    await page.getByRole('button', { name: /Flight Route Lookup/i }).click();
    await page.getByTestId('flight-number-input').fill('AA123');
    await page.getByTestId('flight-number-input').press('Enter');
    const progress = page.getByRole('group', { name: 'Flight progress' });
    await expect(progress.locator('time[title="America/Los_Angeles"]')).toHaveText(/P[SD]T/);
    await expect(progress.locator('time[title="America/New_York"]')).toHaveText(/E[SD]T/);
    await expect(progress.getByText('1h 0m')).toBeVisible();
    await expect(progress.getByText('2h 0m')).toBeVisible();
  });

  test('matches the exact callsign for a flight number and rejects unrelated search results', async ({ page }) => {
    const other = { ...SAMPLE_AIRCRAFT.aircraft[0], icao24: 'a12345', callsign: 'UAL2096A' };
    await page.route('**/api/aviation/aircraft/callsign**', route => route.fulfill({
      json: { ...SAMPLE_AIRCRAFT, aircraft: [other, ...SAMPLE_AIRCRAFT.aircraft], count: 2 },
    }));
    await page.goto('/aviation?flight=UA2096', { waitUntil: 'domcontentloaded' });
    const panel = page.getByTestId('aircraft-selection-panel');
    await expect(panel.getByText('UAL2096', { exact: true })).toBeVisible();
    await panel.getByRole('button', { name: 'Close selection' }).click();
    await page.getByTestId('aircraft-search-input').fill('UA 20');
    await page.getByTestId('aircraft-search-submit').click();
    await expect(page.getByText('No live aircraft found for UAL20')).toBeVisible();
    await expect(panel).toHaveCount(0);
  });

  test('closing a flight before the map is ready cancels the pending camera move', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const sprites = Promise.withResolvers<void>();
    await page.route('**/aviation/plane-helicopter.svg', async route => {
      await sprites.promise;
      await route.continue();
    });
    await page.goto('/aviation?flight=UA2096', { waitUntil: 'domcontentloaded' });
    const panel = page.getByTestId('aircraft-selection-panel');
    await expect(panel.getByText('KLAX-KDEN')).toBeVisible();
    await panel.getByRole('button', { name: 'Close selection' }).click();
    sprites.resolve();
    await expect(page.getByRole('region', { name: 'Area flights' }).getByRole('button')).toBeVisible();
    const poll = page.waitForRequest(/\/api\/aviation\/aircraft\?/);
    await page.locator('.maplibregl-ctrl-zoom-in').click();
    const params = new URL((await poll).url()).searchParams;
    // The map should still be centered on the initial US overview.
    expect(Number(params.get('lon'))).toBeCloseTo(-98.35, 1);
  });

  test('deep link ?flight= selects aircraft and opens panel', async ({ page }) => {
    const callsignPromise = page.waitForResponse(
      (res) => res.url().includes('/api/aviation/aircraft/callsign') && res.ok(),
    );
    await page.goto('/aviation?flight=UAL2096', { waitUntil: 'domcontentloaded' });
    await callsignPromise;

    await expect(page.getByTestId('aircraft-selection-panel')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('aircraft-selection-panel').getByText('UAL2096')).toBeVisible();
  });

  test('plots the filing on selection and keeps it while inspecting weather', async ({ page }) => {
    const now = Date.now();
    const area = {
      type: 'Feature',
      // Cover both the default center (-98.35, 39.5) and the filed route throughout the camera transition.
      geometry: { type: 'Polygon', coordinates: [[[-123, 31], [-95, 31], [-95, 44], [-123, 44], [-123, 31]]] },
      properties: {
        id: 'test-area', type: 'SIGMET', hazard: 'Turbulence',
        validFrom: new Date(now - 60000).toISOString(), validTo: new Date(now + 3600000).toISOString(),
      },
    };
    await page.route('**/api/aviation/alerts**', route => route.fulfill({
      json: { ...SAMPLE_ALERTS, timestamp: new Date(now).toISOString(), weather: { complete: true, areas: [area] } },
    }));
    const lookups: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/aircraft/filed-route?')) lookups.push(request.url());
    });
    await page.route('**/api/aviation/aircraft/timing**', route => {
      lookups.push(new URL(route.request().url()).search);
      return route.fulfill({ json: {
        origin: 'KLAX', destination: 'KDEN', departed: new Date(now - 600000).toISOString(),
        fetchedAt: new Date(now).toISOString(),
        filed: {
          origin: 'KLAX', destination: 'KDEN', text: 'KLAX..LAS..KDEN',
          cycle: '2026-12-24', unresolved: [],
          fixes: [{ name: 'LAS', lat: 36, lon: -115 }], fetchedAt: new Date(now).toISOString(),
        },
      } });
    });
    await page.goto('/aviation', { waitUntil: 'domcontentloaded' });
    const map = page.getByRole('region', { name: 'Live aircraft map' });
    const flight = page.getByRole('region', { name: 'Area flights' }).getByRole('button', { name: /UAL2096/ });
    await expect(flight).toBeVisible();
    expect(lookups).toEqual([]);
    await flight.click();
    await expect(map.getByText(/Filed route · 1 fix/)).toBeVisible();
    await expect(page.getByRole('button', { name: /filed route/i })).toHaveCount(0);
    const selector = map.getByRole('combobox', { name: 'Inspect weather advisory' });
    await selector.focus();
    await selector.press('ArrowDown');
    await selector.press('Enter');
    await expect(map.getByText('SIGMET · Turbulence')).toBeVisible();
    await map.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await expect(map.getByText('SIGMET · Turbulence')).toBeHidden();
    await expect(page.getByText('KLAX..LAS..KDEN')).toBeVisible();
    await expect(page.getByRole('link', { name: 'FreeFlightMap' })).toBeVisible();
    await expect(page.getByText('FAA NASR · 2026-12-24')).toBeVisible();
    await expect(map.getByText(/Filed route · 1 fix/)).toBeVisible();
    // Clicking a blank canvas while MapLibre is still drawing clears the selection.
    const canvas = map.locator('canvas');
    await expect(async () => {
      await canvas.hover({ timeout: 2000 });
      await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 500 });
    }).toPass({ timeout: 12000 });
    await canvas.click();
    await expect(map.getByText('SIGMET · Turbulence')).toBeVisible();
    await map.getByRole('checkbox', { name: /SIGMET/ }).uncheck();
    await expect(map.getByText('SIGMET · Turbulence')).toBeHidden();
    await expect(page.getByText('KLAX..LAS..KDEN')).toBeVisible();
    expect(lookups).toEqual(['?callsign=UAL2096&filed=1']);
    await page.getByRole('button', { name: 'Close selection' }).click();
    await expect(map.getByText(/Filed route ·/)).toBeHidden();
  });

  test('labels gaps when a filed procedure cannot be resolved', async ({ page }) => {
    await page.route('**/api/aviation/aircraft/timing**', route =>
      route.fulfill({ json: {
        origin: 'KLAX', destination: 'KDEN', departed: new Date(Date.now() - 600000).toISOString(),
        fetchedAt: new Date().toISOString(),
        filed: {
          origin: 'KLAX', destination: 'KDEN', text: 'KLAX.EXAMP1.LAS..KDEN',
          cycle: '2026-12-24', unresolved: ['EXAMP1'], fetchedAt: new Date().toISOString(),
          fixes: [null, { name: 'LAS', lat: 36.0797, lon: -115.1598 }],
        },
      } }));
    await page.goto('/aviation?flight=UAL2096', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Map gaps at EXAMP1')).toBeVisible();
    await expect(page.getByText('Partial filed route · 1 fix')).toBeVisible();
    await expect(page.getByText('Estimated direct route')).toBeHidden();
  });

  test('keeps the estimate explicit if a filing cannot be retrieved', async ({ page }) => {
    await page.route('**/api/aviation/aircraft/timing**', route =>
      route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
    await page.goto('/aviation?flight=UAL2096', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Filed route unavailable/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry filed route' })).toBeVisible();
    await expect(page.getByText('Estimated direct route')).toBeVisible();
    await expect(page.getByText(/Advisories unavailable/)).toBeVisible();
  });

  test('does not report all clear when the map snapshot is incomplete', async ({ page }) => {
    await page.route('**/api/aviation/alerts**', route => route.fulfill({ json: {
      alerts: [], timestamp: new Date().toISOString(), weather: { complete: false, areas: [] },
    } }));
    await openDetailConsole(page);
    await page.getByRole('button', { name: /Aviation Alerts Feed/i }).click();
    await expect(page.locator('#aviation-alerts-panel')).toContainText('Incomplete coverage');
    await expect(page.getByText(/ALL CLEAR|^OK$/)).toHaveCount(0);
  });

  test('counts only current advisories even when the ticker is capped', async ({ page }) => {
    const now = Date.now();
    const stamp = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
    const alerts = Array.from({ length: 11 }, (_, i) => ({
      ...SAMPLE_ALERTS.alerts[1], id: String(i), validFrom: stamp(-5), validTo: stamp(15),
    }));
    await page.route('**/api/aviation/alerts**', route => route.fulfill({ json: {
      alerts: [...alerts, { ...SAMPLE_ALERTS.alerts[0], validFrom: stamp(-15), validTo: stamp(-1) },
        { ...SAMPLE_ALERTS.alerts[0], validFrom: stamp(5), validTo: stamp(20) }],
      timestamp: stamp(0), weather: { complete: false, areas: [] },
    } }));
    await openDetailConsole(page);
    const feed = page.getByRole('button', { name: /Aviation Alerts Feed/i });
    await expect(feed).toContainText('11 ACTIVE');
    await feed.click();
    await expect(page.getByLabel('Alert 1 of 10', { exact: true })).toBeVisible();
  });

  test('shows filed schedule estimates and clears them on a missed lookup', async ({ page }) => {
    await page.route('**/api/aviation/flight-lookup**', route => {
      const params = new URL(route.request().url()).searchParams;
      if (params.get('flight') !== 'AA123' || params.has('mock')) {
        return route.fulfill({ status: 404, json: { success: false, error: 'No filed plan found.' } });
      }
      return route.fulfill({ json: {
        success: true,
        data: {
          ...SAMPLE_FLIGHT_LOOKUP.data, source: 'freeflightmap', mock: false,
          departureTimeZone: 'America/Los_Angeles', arrivalTimeZone: 'America/New_York',
          estimatedDeparture: '2026-12-31T21:15:00Z', estimatedArrival: '2027-01-01T02:45:00Z',
          schedule: { provider: 'oag', departure: '2026-12-31T21:00:00Z', arrival: '2027-01-01T02:45:00Z' },
        },
      } satisfies FlightLookupResponse });
    });
    await openDetailConsole(page);
    await page.getByRole('button', { name: /Flight Route Lookup/i }).click();
    const input = page.getByTestId('flight-number-input');
    await input.fill('AA123');
    await input.press('Enter');
    await expect(page.getByText('Upcoming filing')).toBeVisible();
    await expect(page.getByText('1:15 PM PST')).toHaveAttribute('datetime', '2026-12-31T21:15:00Z');
    await expect(page.getByText('9:45 PM EST')).toHaveCount(2);
    await expect(page.getByText('1:00 PM PST')).toHaveAttribute('datetime', '2026-12-31T21:00:00Z');
    await expect(page.getByRole('link', { name: 'OAG schedule' })).toBeVisible();
    await expect(page.getByText('15 min late')).toBeVisible();
    await expect(page.getByText('On time', { exact: true })).toBeVisible();
    await expect(page.getByRole('term').filter({ hasText: /Est. (departure|arrival).*Dec 31/ })).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'FreeFlightMap' })).toBeVisible();
    await expect(page.getByTestId('arrival-input')).toHaveValue('KJFK');
    await input.fill('AA999');
    await input.press('Enter');
    await expect(page.getByTestId('flight-search-error')).toHaveText('No filed plan found.');
    await expect(page.getByText('Upcoming filing')).toHaveCount(0);
    await expect(page.getByText('15 min late')).toHaveCount(0);
    await expect(page.getByTestId('arrival-input')).toHaveValue('');
  });

  test('detail console reveals flight lookup demo badge', async ({ page }) => {
    // Demo mode selects synthetic data on the server, but the real endpoint
    // still shares a rate-limit bucket with every other test on the runner.
    // Keep this UI check isolated, as with the other aviation API fixtures.
    await page.route('**/api/aviation/flight-lookup**', (route) =>
      route.fulfill({ json: SAMPLE_FLIGHT_LOOKUP }),
    );
    await openDetailConsole(page);

    const routeButton = page.getByRole('button', { name: /Flight Route Lookup/i });
    await routeButton.waitFor({ state: 'visible', timeout: 30000 });
    await routeButton.click();
    await expect(routeButton).toHaveAttribute('aria-expanded', 'true');

    const flightInput = page.getByTestId('flight-number-input');
    await expect(flightInput).toBeVisible({ timeout: 30000 });

    // Exercise the demo toggle and verify it is sent to the API, rather than
    // letting a successful fixture hide a regression in the request parameters.
    const demoToggle = page.getByTestId('aviation-demo-mode-toggle');
    await expect(demoToggle).toBeVisible();
    await demoToggle.check();
    // The search handler closes over demo mode, so a click landing before the
    // re-render would query live data and never show the badge. This caption
    // only appears once the component has re-rendered with demo mode on.
    await expect(page.getByText('Forcing mock data')).toBeVisible({ timeout: 10000 });

    await flightInput.fill('AA123');
    const lookupResponse = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/aviation/flight-lookup',
    );
    await page.getByTestId('flight-search-button').click();
    const response = await lookupResponse;
    const params = new URL(response.url()).searchParams;
    expect(params.get('flight')).toBe('AA123');
    expect(params.get('mock')).toBe('1');

    const flightCard = page.getByLabel('Flight AA123 from Los Angeles to New York', { exact: true });
    await expect(flightCard.getByText('Demo data', { exact: true })).toBeVisible();
    await expect(flightInput).toHaveValue('');
  });

  test('manual routes accept airport aliases and weather-only keeps weather tools available', async ({ page }) => {
    await openDetailConsole(page);
    await page.getByRole('button', { name: /Flight Route Lookup/i }).click();
    await page.getByTestId('departure-input').fill('SFO');
    await page.getByTestId('arrival-input').fill('KDEN');
    await page.getByTestId('search-route-button').click();
    await expect(page.getByText(/Unable to resolve airport coordinates/)).toBeHidden();
    await expect(page.getByTestId('search-route-button')).toBeEnabled();
    await expect(page.getByText(/No turbulence reports|PIREP.*along route|Reports Along Route/i).first()).toBeVisible();
    await page.getByRole('button', { name: 'Use weather-only view', exact: true }).first().click();
    await expect(page.getByTestId('live-aircraft-map')).toBeHidden();
    await expect(page.getByTestId('flight-weather-brief')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hub Conditions' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show live aircraft traffic' })).toBeVisible();
  });

  test('detail console turbulence map mounts with OpenLayers viewport', async ({ page }) => {
    await openDetailConsole(page);

    const mapRegion = page.getByRole('region', {
      name: /Turbulence pilot reports map/i,
    });
    await expect(mapRegion).toBeVisible({ timeout: 15000 });
    await expect(mapRegion.locator('.ol-viewport')).toBeVisible({ timeout: 15000 });
  });

  test('theme tokens cascade to aviation surface', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('weather-edu-theme', 'nord'));
    await page.goto('/aviation', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'nord');

    const severityValue = await page.evaluate(() => {
      return getComputedStyle(document.documentElement)
        .getPropertyValue('--severity-extreme')
        .trim();
    });
    expect(severityValue.length).toBeGreaterThan(0);
  });
});
