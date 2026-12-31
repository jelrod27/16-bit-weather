import type { WeatherData } from '@/lib/types';
import type { Page} from '@playwright/test';
import { expect } from '@playwright/test';
import { stargazerE2eFixture } from './stargazer-e2e-fixture';

/** True when E2E targets a deployed preview/prod URL (not localhost). */
export function isRemotePreviewTarget(): boolean {
  const baseUrl = process.env.PLAYWRIGHT_TEST_BASE_URL;
  if (!baseUrl) return false;

  try {
    const { hostname } = new URL(baseUrl);
    return hostname !== '127.0.0.1' && hostname !== 'localhost';
  } catch {
    return false;
  }
}

/** Dismiss the Bitwatch takeover when a covering warning is already on screen. */
export async function dismissWarningTakeoverIfPresent(page: Page): Promise<void> {
  const takeover = page.getByRole('alertdialog')
  try {
    await takeover.waitFor({ state: 'visible', timeout: 8000 })
  } catch {
    return
  }
  await takeover.getByRole('button', { name: /Dismiss this warning/i }).click()
  await expect(takeover).toBeHidden()
}

type StubOptions = {
  cityName?: string;
  country?: string;
  lat?: number;
  lon?: number;
  tempF?: number;
  humidity?: number;
  pressure?: number;
  conditionMain?: string;
  conditionDescription?: string;
  moonPhase?: WeatherData['moonPhase'];
};

const defaultOptions: Required<StubOptions> = {
  cityName: 'New York',
  country: 'US',
  lat: 40.7128,
  lon: -74.006,
  tempF: 72,
  humidity: 45,
  pressure: 1015,
  conditionMain: 'Clear',
  conditionDescription: 'clear sky',
  moonPhase: null,
};

export async function stubWeatherApis(page: Page, opts: StubOptions = {}): Promise<void> {
  const o = { ...defaultOptions, ...opts };

  // Geocoding: ZIP returns object, direct returns array
  await page.route('**/api/weather/geocoding**', async (route) => {
    const url = route.request().url();
    const isZip = url.includes('zip=');
    if (isZip) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name: o.cityName, lat: o.lat, lon: o.lon, country: o.country })
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { name: o.cityName, lat: o.lat, lon: o.lon, country: o.country, state: 'NY' }
      ])
    });
  });

  // Dashboard weather (Open-Meteo-backed summary + optional detail expand)
  await page.route('**/api/dashboard-weather**', async (route) => {
    const url = new URL(route.request().url())
    const detail = url.searchParams.get('detail') === '1' || url.searchParams.get('detail') === 'true'
    const current = {
      temperature: o.tempF,
      description: o.conditionDescription,
      humidity: o.humidity,
      windSpeed: 5,
      icon: '01d',
      feelsLike: o.tempF - 2,
      pressure: o.pressure,
      visibility: 10,
      units: 'imperial' as const,
    }
    if (!detail) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(current),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        current,
        forecast: [
          {
            day: 'Mon',
            highTemp: o.tempF + 5,
            lowTemp: o.tempF - 5,
            condition: 'sunny',
            description: o.conditionDescription,
          },
        ],
        uvIndex: 5,
      }),
    })
  });

  await page.route('**/api/weather/pollen**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ tree: {}, grass: {}, weed: {} })
  }));

  await page.route('**/api/weather/air-quality**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ aqi: 30, category: 'Good' })
  }));

  const precipLocation = `${o.cityName}, ${o.country}`;
  const nowIso = new Date().toISOString();
  const forecastDay = nowIso.split('T')[0];

  await page.route('**/api/open-meteo/forecast**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      latitude: o.lat,
      longitude: o.lon,
      moonPhase: o.moonPhase,
      timezone: 'America/New_York',
      utc_offset_seconds: -14400,
      current: {
        temperature_2m: o.tempF,
        relative_humidity_2m: o.humidity,
        weather_code: 0,
        wind_speed_10m: 5,
        wind_direction_10m: 45,
        wind_gusts_10m: 12,
        surface_pressure: o.pressure,
        uv_index: 5,
      },
      daily: {
        time: [forecastDay],
        temperature_2m_max: [o.tempF + 3],
        temperature_2m_min: [o.tempF - 3],
        weather_code: [0],
        precipitation_probability_max: [20],
        sunrise: [`${forecastDay}T06:00`],
        sunset: [`${forecastDay}T20:00`],
      },
      hourly: {
        time: Array.from({ length: 48 }, (_, i) => {
          // The response uses New York wall-clock strings with a -04:00 offset.
          const d = new Date(Date.now() - 4 * 60 * 60 * 1000 + i * 60 * 60 * 1000);
          return d.toISOString().slice(0, 16);
        }),
        temperature_2m: Array.from({ length: 48 }, () => o.tempF),
        weather_code: Array.from({ length: 48 }, () => 0),
        precipitation_probability: Array.from({ length: 48 }, () => 20),
        wind_speed_10m: Array.from({ length: 48 }, () => 5),
        wind_direction_10m: Array.from({ length: 48 }, () => 45),
        relative_humidity_2m: Array.from({ length: 48 }, () => o.humidity),
        visibility: Array.from({ length: 48 }, () => 16000),
      },
    })
  }));

  await page.route('**/api/open-meteo/air-quality**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ current: { us_aqi: 30 } })
  }));

  // Regex (not globs): `**/precipitation**` matches `.../precipitation-history` because ** spans `-history`;
  // Playwright checks routes last-registered-first, so the wrong stub could win without exact paths.
  await page.route(/.*\/api\/weather\/precipitation-history(?:\?.*)?$/, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      currentRain: 0,
      currentSnow: 0,
      rain24h: 0.12,
      snow24h: 0,
      todayRain: 0.08,
      yesterdayRain: 0.04,
      todaySnow: 0,
      yesterdaySnow: 0,
      lastUpdated: nowIso,
      dataSource: 'day_summary',
      dataAvailable: true,
      dataQuality: 'full',
    }),
  }));

  await page.route(/.*\/api\/weather\/precipitation(?:\?.*)?$/, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      location: precipLocation,
      coordinates: { lat: o.lat, lon: o.lon },
      current: {
        snowDepth: 0,
        snowfall24h: 0,
        snowfall48h: 0,
        snowfall7d: 0,
        rainfall24h: 0.12,
        rainfall48h: 0.2,
        rainfall7d: 0.45,
      },
      forecast: [
        {
          date: forecastDay,
          expectedSnow: 0,
          expectedRain: 0.05,
          probability: 20,
        },
      ],
      source: 'e2e-stub',
      timestamp: nowIso,
    }),
  }));
}

export async function seedFreshWeatherCache(page: Page, opts: StubOptions = {}): Promise<void> {
  const o = { ...defaultOptions, ...opts };
  const sampleWeather = {
    location: `${o.cityName}, ${o.country}`,
    country: o.country,
    temperature: o.tempF,
    unit: '°F',
    condition: o.conditionMain,
    description: o.conditionDescription,
    humidity: o.humidity,
    wind: { speed: 5, direction: 'NE', gust: 12 },
    pressure: `${o.pressure} hPa`,
    sunrise: '6:00 am',
    sunset: '8:00 pm',
    forecast: [
      {
        day: 'Monday',
        highTemp: o.tempF + 3,
        lowTemp: o.tempF - 3,
        condition: 'Sunny',
        description: 'Clear sky',
        details: {
          humidity: o.humidity,
          windSpeed: 5,
          windDirection: 'NE',
          pressure: `${o.pressure} hPa`,
          precipitationChance: 0,
          visibility: 10,
          uvIndex: 5,
        },
        hourlyForecast: [{ time: '10 AM', temp: o.tempF, condition: 'Sunny', precipChance: 0 }],
      },
    ],
    moonPhase: o.moonPhase,
    uvIndex: 5,
    aqi: 30,
    aqiCategory: 'Good',
    pollen: { tree: {}, grass: {}, weed: {} },
    coordinates: { lat: o.lat, lon: o.lon },
  };

  await page.addInitScript((data) => {
    const now = Date.now();
    window.localStorage.setItem('bitweather_city', data.sampleWeather.location);
    window.localStorage.setItem('bitweather_weather_data', JSON.stringify(data.sampleWeather));
    window.localStorage.setItem('bitweather_cache_timestamp', String(now));
    // Disable auto-location to prevent test interference
    window.localStorage.setItem('bitweather_user_preferences', JSON.stringify({
      settings: {
        units: 'imperial',
        theme: 'dark',
        cacheEnabled: true,
        auto_location: false
      },
      updatedAt: now
    }));
  }, { sampleWeather });
}

export async function setupStableApp(page: Page, opts: StubOptions = {}): Promise<void> {
  // Set test mode cookie to bypass middleware auth checks
  // IMPORTANT: Use origin only to avoid path-scoped cookies that won't be sent to /
  const rawTestUrl = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://127.0.0.1:3000';
  const parsedUrl = new URL(rawTestUrl);
  const testUrlOrigin = parsedUrl.origin;
  const isHttps = parsedUrl.protocol === 'https:';
  
  await page.context().addCookies([{
    name: 'playwright-test-mode',
    value: 'true',
    url: testUrlOrigin,
    httpOnly: false,
    secure: isHttps,
    sameSite: 'Lax',
  }]);

  await seedFreshWeatherCache(page, opts);
  await stubWeatherApis(page, opts);
  
  // Stub IP geolocation services (they fail in cloud browsers)
  await page.route('**/ipapi.co/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ city: 'New York', region: 'NY', country: 'US', latitude: 40.7128, longitude: -74.006 })
  }));
  
  await page.route('**/ipinfo.io/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ city: 'New York', region: 'NY', country: 'US', loc: '40.7128,-74.006' })
  }));
}

// ═══════════════════════════════════════════════════════════
//   AUTHENTICATION HELPERS
//   ═══════════════════════════════════════════════════════════

export async function setupMockAuth(page: Page, userId: string = '00000000-0000-0000-0000-000000000000'): Promise<void> {
  const mockSession = {
    access_token: 'mock-access-token',
    refresh_token: 'mock-refresh-token',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      email: 'test@example.com',
      aud: 'authenticated',
      role: 'authenticated',
      email_confirmed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
  };

  await page.route('**/auth/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    const method = route.request().method();

    if (pathname.includes('/token') || url.searchParams.has('grant_type')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        },
        body: JSON.stringify(mockSession),
      });
    }

    if (pathname.includes('/user') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'Access-Control-Allow-Origin': '*',
        },
        body: JSON.stringify({
          user: mockSession.user,
        }),
      });
    }

    // Default: return session for any auth endpoint
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify(mockSession),
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();

    if (request.url().includes('/profiles')) {
      route.continue();
      return;
    }

    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  // Use origin only to avoid path-scoped cookies that won't be sent to /
  const rawTestUrl2 = process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://127.0.0.1:3000';
  const parsedUrl2 = new URL(rawTestUrl2);
  const testUrlOrigin2 = parsedUrl2.origin;
  const isHttps2 = parsedUrl2.protocol === 'https:';

  // Format the storage adapter expects (per @supabase/ssr): cookie name
  // `sb-${projectRef}-auth-token` where projectRef is the first DNS label
  // of NEXT_PUBLIC_SUPABASE_URL, value `base64-${base64url(JSON.stringify(session))}`.
  // The mock session is short enough to avoid cookie chunking.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  const sessionJson = JSON.stringify(mockSession);
  const base64url = Buffer.from(sessionJson, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const supabaseAuthCookieValue = `base64-${base64url}`;

  await page.context().addCookies([
    {
      // The supabase-ssr auth cookie itself. With this present, the browser
      // client's `auth.getSession()` resolves to the mock session at startup
      // and ProtectedRoute renders the page instead of redirecting to /auth/login.
      name: storageKey,
      value: supabaseAuthCookieValue,
      url: testUrlOrigin2,
      httpOnly: false,
      secure: isHttps2,
      sameSite: 'Lax' as const,
    },
  ]);
}

export async function stubSupabaseProfile(page: Page, profile: any): Promise<void> {
  await page.route('**/rest/v1/profiles**', async (route) => {
    const request = route.request();
    const method = request.method();

    if (method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([profile])
      });
    }

    if (method === 'PATCH') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ ...profile, ...request.postDataJSON() }])
      });
    }

    route.continue();
  });

  await page.route('**/api/user/preferences**', (route) => {
    const method = route.request().method();

    if (method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          preferences: {
            user_id: profile.id || '00000000-0000-0000-0000-000000000000',
            auto_location: true,
            temperature_unit: 'fahrenheit',
            theme: 'dark'
          }
        })
      });
    }

    if (method === 'PUT') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          preferences: {
            user_id: profile.id || '00000000-0000-0000-0000-000000000000',
            auto_location: true,
            temperature_unit: 'fahrenheit',
            theme: 'dark'
          }
        })
      });
    }

    route.continue();
  });
}

// ═══════════════════════════════════════════════════════════
//   RADAR MAP HELPERS
//   ═══════════════════════════════════════════════════════════

const transparentPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

/** Deterministic stubs for the home hub discovery row (alerts, SPC, news, stargazer). */
export async function stubHomeHubApis(page: Page, { warnings = true } = {}): Promise<void> {
  await page.route('**/api/weather/alerts**', (route) => {
    const url = new URL(route.request().url());
    if (!warnings) {
      return route.fulfill({ json: url.searchParams.get('detail') === '1'
        ? { alerts: [], total: 0 }
        : { type: 'FeatureCollection', features: [] } });
    }
    if (url.searchParams.get('detail') === '1') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          alerts: [{
            id: 'alert-1',
            event: 'Severe Thunderstorm Warning',
            severity: 'Severe',
            headline: 'Severe Thunderstorm Warning for test area',
            areaDesc: 'Test County',
            urgency: 'Immediate',
            expires: new Date(Date.now() + 3600000).toISOString(),
            sent: new Date().toISOString(),
            effective: new Date().toISOString(),
            ends: new Date(Date.now() + 3600000).toISOString(),
            description: 'Take shelter.',
            instruction: 'Move indoors.',
            certainty: 'Likely',
            response: 'Shelter',
            sender: 'NWS',
            geometry: null,
          }],
          wis: {
            score: 45,
            level: 'orange',
            label: 'Elevated',
            activeWarnings: 1,
            activeWatches: 0,
            activeAdvisories: 0,
            totalAlerts: 1,
            nwsWarnings: 1,
            nwsWatches: 0,
            nwsAdvisories: 0,
          },
          total: 1,
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [[[-74.2, 40.6], [-73.8, 40.6], [-73.8, 40.9], [-74.2, 40.9], [-74.2, 40.6]]],
          },
          properties: {
            id: 'alert-1',
            event: 'Severe Thunderstorm Warning',
            severity: 'Severe',
            headline: 'Severe Thunderstorm Warning for test area',
            areaDesc: 'Test County',
            instruction: 'Move indoors.',
          },
        }],
      }),
    });
  });

  await page.route('**/api/weather/spc-outlook**', (route) => {
    const url = new URL(route.request().url());
    const hasPoint = url.searchParams.has('point');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [[[-75, 40], [-73, 40], [-73, 42], [-75, 42], [-75, 40]]],
          },
          properties: {
            LABEL: 'SLGT',
            LABEL2: 'Slight Risk',
            fill: '#FFE066',
            stroke: '#facc15',
          },
        }],
        pointRisk: hasPoint
          ? { riskCode: 'SLGT', label: 'Slight', fill: '#FFE066' }
          : null,
      }),
    });
  });

  await page.route(/\/api\/news\/rss/, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      status: 'ok',
      items: [],
      happeningNow: [{
        id: 'hub-headline-1',
        title: 'M6.2 earthquake strikes test region',
        description: 'Test headline for home hub',
        url: 'https://earthquake.usgs.gov/',
        source: 'USGS',
        category: 'earthquakes',
        priority: 'high',
        magnitude: 6.2,
        timestamp: new Date().toISOString(),
      }],
      featured: null,
      stats: { byCategory: {}, errors: [], enabledSources: [] },
      lastUpdated: new Date().toISOString(),
      categories: {},
    }),
  }));

  await page.route(/\/api\/stargazer/, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(stargazerE2eFixture()),
  }));
}

export async function stubRadarApis(page: Page, { forecast = false } = {}): Promise<void> {
  const metadataFrames = Array.from({ length: 13 }, (_, index) => {
    const epochSeconds = 1718841600 - (12 - index) * 600
    return {
      timestamp: epochSeconds * 1000,
      isoTime: new Date(epochSeconds * 1000).toISOString(),
      epochSeconds,
      offsetMinutes: index === 12 ? 0 : -((12 - index) * 10),
      isLive: index === 12,
      tilePath: `/v2/radar/${epochSeconds}`,
    }
  })

  const futureFrames = forecast ? [15, 30, 45].map(offsetMinutes => {
    const epochSeconds = 1718841600 + offsetMinutes * 60
    return {
      timestamp: epochSeconds * 1000,
      isoTime: new Date(epochSeconds * 1000).toISOString(),
      epochSeconds, offsetMinutes, isLive: false, isForecast: true,
      tilePath: `/iem/hrrr::REFP-F00${offsetMinutes}-202406200000`,
    }
  }) : []

  await page.route('**/api/radar/metadata**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      location: { lat: 40.7128, lon: -74.006 },
      generatedAt: new Date(1718841600 * 1000).toISOString(),
      selectedProvider: {
        id: 'rainviewer',
        displayName: 'RainViewer Radar',
        shortName: 'RainViewer',
        coverage: 'global',
        protocol: 'xyz',
        attribution: 'RainViewer',
        refreshIntervalSeconds: 300,
        frameStepMinutes: 10,
        pastMinutes: 120,
        supportsAnimation: true,
        qualityTier: 'community',
        notes: [],
      },
      frames: [...metadataFrames, ...futureFrames],
      refreshIntervalSeconds: 300,
      legend: [],
      selectionReason: 'RainViewer global composite selected for test coverage region.',
      coverageRegion: 'us',
      rainviewer: {
        host: 'https://tilecache.rainviewer.com',
        generated: 1718841600,
        version: '2.0',
        colorScheme: 2,
        smooth: true,
        snow: true,
        tileSize: 512,
      },
    }),
  }))

  await page.route('**/api/radar/tile/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: transparentPng,
  }));

  await page.route('**/api/weather/noaa-wms**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: transparentPng,
  }));

  await page.route('**/mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: transparentPng,
  }));

  await page.route('**/geo.weather.gc.ca/geomet/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: transparentPng,
  }));

  await page.route('**/tilecache.rainviewer.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: transparentPng,
  }));

  await page.route('**/basemaps.cartocdn.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: transparentPng,
  }));

  await stubHomeHubApis(page);

  await page.route('**/api/weather/storm-reports**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      reports: [{
        category: 'hail',
        time: '2100',
        size: '1.00',
        location: 'Test City',
        county: 'Test',
        state: 'NY',
        lat: 40.75,
        lon: -74,
        comments: 'Test hail report',
        date: '2026-06-18',
      }],
      total: 1,
      days: 2,
    }),
  }));
}

export async function navigateToRadarPage(page: Page, location = 'New York, US'): Promise<void> {
  await page.goto(`/radar?location=${encodeURIComponent(location)}`, { waitUntil: 'domcontentloaded' });
}

export async function waitForRadarToLoad(page: Page): Promise<void> {
  const radarContainer = page.locator('[data-radar-container]').first();
  await expect(radarContainer).toBeVisible({ timeout: 20000 });
  // A wide overview can start on the globe with the classic map mounted but hidden.
  await expect(radarContainer.locator('.ol-viewport:visible, .maplibregl-canvas:visible').first()).toBeVisible({ timeout: 20000 });
}
