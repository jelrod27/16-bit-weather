/**
 * Unit tests for Open-Meteo adapter
 *
 * jsdom = client path (same-origin /api proxies).
 * Server path is covered by temporarily removing `window`.
 */

const mockFetchOpenMeteoForecast = jest.fn();
const mockFetchOpenMeteoAirQuality = jest.fn();
const mockFetchPollenData = jest.fn().mockResolvedValue({
  tree: { Tree: 'No Data' },
  grass: { Grass: 'No Data' },
  weed: { Weed: 'No Data' },
});
const mockFetchPollenForLocation = jest.fn();
const mockIsServerRuntime = jest.fn(() => false);

jest.mock('@/lib/open-meteo', () => ({
  fetchOpenMeteoForecast: (...args: unknown[]) => mockFetchOpenMeteoForecast(...args),
  fetchOpenMeteoAirQuality: (...args: unknown[]) => mockFetchOpenMeteoAirQuality(...args),
}));

jest.mock('@/lib/weather/weather-forecast', () => ({
  fetchPollenData: (...args: unknown[]) => mockFetchPollenData(...args),
}));

jest.mock('@/lib/pollen/fetch-pollen', () => ({
  fetchPollenForLocation: (...args: unknown[]) => mockFetchPollenForLocation(...args),
}));

jest.mock('@/lib/runtime-env', () => ({
  isServerRuntime: () => mockIsServerRuntime(),
}));

import { buildWeatherDataFromOpenMeteo, fetchHourlyViaApi } from '@/lib/weather/open-meteo-adapter';
import { getForecastBrief } from '@/lib/weather/forecast-brief';
import type {
  OpenMeteoAirQualityResponse,
  OpenMeteoForecastResponse,
} from '@/lib/open-meteo-types';

const originalFetch = global.fetch;
const mockFetch = jest.fn();
global.fetch = mockFetch;

afterAll(() => {
  global.fetch = originalFetch;
});

function makeForecastResponse(): OpenMeteoForecastResponse & Required<Pick<OpenMeteoForecastResponse, 'current' | 'hourly' | 'daily'>> {
  return {
    latitude: 40.71,
    longitude: -74.01,
    generationtime_ms: 0.5,
    utc_offset_seconds: -18000,
    timezone: 'America/New_York',
    timezone_abbreviation: 'EST',
    elevation: 10,
    current: {
      time: '2025-03-25T14:00',
      interval: 900,
      temperature_2m: 55.4,
      relative_humidity_2m: 62,
      apparent_temperature: 52.1,
      is_day: 1,
      precipitation: 0,
      weather_code: 2,
      cloud_cover: 50,
      surface_pressure: 1018.5,
      wind_speed_10m: 12.3,
      wind_direction_10m: 225,
      wind_gusts_10m: 18.7,
      uv_index: 4.2,
    },
    daily: {
      time: ['2025-03-25', '2025-03-26', '2025-03-27', '2025-03-28', '2025-03-29', '2025-03-30', '2025-03-31'],
      weather_code: [2, 3, 61, 0, 1, 2, 80],
      temperature_2m_max: [60, 58, 52, 65, 63, 61, 59],
      temperature_2m_min: [42, 40, 38, 44, 43, 41, 39],
      apparent_temperature_max: [57, 55, 48, 62, 60, 58, 56],
      apparent_temperature_min: [38, 36, 34, 40, 39, 37, 35],
      sunrise: ['2025-03-25T06:52', '2025-03-26T06:50', '2025-03-27T06:49', '2025-03-28T06:47', '2025-03-29T06:46', '2025-03-30T06:44', '2025-03-31T06:43'],
      sunset: ['2025-03-25T19:15', '2025-03-26T19:16', '2025-03-27T19:17', '2025-03-28T19:18', '2025-03-29T19:19', '2025-03-30T19:20', '2025-03-31T19:21'],
      daylight_duration: [44580, 44640, 44700, 44760, 44820, 44880, 44940],
      uv_index_max: [5, 4, 2, 6, 5, 4, 3],
      precipitation_sum: [0, 0, 0.5, 0, 0, 0.2, 0],
      precipitation_probability_max: [10, 20, 80, 5, 10, 30, 15],
      wind_speed_10m_max: [15, 18, 22, 10, 12, 14, 16],
      wind_gusts_10m_max: [25, 30, 35, 18, 20, 22, 24],
    },
    hourly: {
      time: Array.from({ length: 168 }, (_, i) => {
        const d = new Date('2025-03-25T00:00:00');
        d.setHours(d.getHours() + i);
        return d.toISOString().slice(0, 16);
      }),
      temperature_2m: Array.from({ length: 168 }, (_, i) => 50 + Math.round(10 * Math.sin(i / 24 * Math.PI))),
      apparent_temperature: Array.from({ length: 168 }, (_, i) => 48 + Math.round(10 * Math.sin(i / 24 * Math.PI))),
      relative_humidity_2m: Array.from({ length: 168 }, () => 65),
      weather_code: Array.from({ length: 168 }, () => 2),
      wind_speed_10m: Array.from({ length: 168 }, () => 8),
      wind_direction_10m: Array.from({ length: 168 }, () => 225),
      uv_index: Array.from({ length: 168 }, () => 3),
      visibility: Array.from({ length: 168 }, () => 10000),
      precipitation: Array.from({ length: 168 }, () => 0),
      precipitation_probability: Array.from({ length: 168 }, () => 10),
    },
  };
}

const mockAirQualityData: OpenMeteoAirQualityResponse = {
  latitude: 40.71,
  longitude: -74.01,
  generationtime_ms: 0.3,
  utc_offset_seconds: -18000,
  timezone: 'America/New_York',
  timezone_abbreviation: 'EST',
  current: {
    time: '2025-03-25T14:00',
    interval: 3600,
    us_aqi: 42,
    pm10: 15,
    pm2_5: 8,
    carbon_monoxide: 200,
    nitrogen_dioxide: 12,
    sulphur_dioxide: 5,
    ozone: 60,
    dust: 3,
    uv_index: 4.2,
  },
  current_units: {},
};

function stubClientApiFetches(forecast: OpenMeteoForecastResponse = makeForecastResponse()) {
  mockFetch.mockImplementation((url: string) => {
    if (String(url).includes('/api/open-meteo/forecast')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(forecast) });
    }
    if (String(url).includes('/api/open-meteo/air-quality')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(mockAirQualityData) });
    }
    return Promise.resolve({ ok: false, status: 404 });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.GOOGLE_POLLEN_API_KEY;
  mockIsServerRuntime.mockReturnValue(false);
  jest.spyOn(Date, 'now').mockReturnValue(new Date('2025-03-25T14:00:00Z').getTime());
  stubClientApiFetches();
  mockFetchOpenMeteoForecast.mockResolvedValue(makeForecastResponse());
  mockFetchOpenMeteoAirQuality.mockResolvedValue(mockAirQualityData);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('buildWeatherDataFromOpenMeteo (client / jsdom)', () => {
  it('publishes the forecast before slow pollen and never presents a missing AQI as zero', async () => {
    const pollen = { tree: { Oak: 'Low' }, grass: {}, weed: {} };
    let finish!: (value: typeof pollen) => void;
    mockFetchPollenData.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const early = jest.fn();
    const full = buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US', early);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(early).toHaveBeenCalledWith(expect.objectContaining({ temperature: 55, aqi: null, environmentPending: true }));
    finish(pollen);
    const result = await full;
    expect(result.forecast).toEqual(early.mock.calls[0][0].forecast);
    expect(result.hourlyForecast).toHaveLength(48);
    expect(result).toMatchObject({ aqi: 42, pollen });
    expect(result.environmentPending).toBeUndefined();
  });

  it('keeps the forecast when the air quality response cannot be decoded', async () => {
    mockFetch.mockImplementation((url: string) => Promise.resolve({
      ok: true,
      json: async () => {
        if (url.includes('air-quality')) throw new Error('Invalid JSON');
        return makeForecastResponse();
      },
    }));
    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');
    expect(result.temperature).toBe(55);
    expect(result.aqi).toBeNull();
    expect(result.aqiCategory).toBeUndefined();
  });

  it.each([502, 503, 504, 'network'])('recovers once from a transient %s for the same location', async fault => {
    if (fault === 'network') mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    else mockFetch.mockResolvedValueOnce({ ok: false, status: fault });
    const result = await fetchHourlyViaApi({ lat: 40.71, lon: -74.01, displayName: 'New York' }, 'metric');
    expect(result.hourlyForecast).toHaveLength(48);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[1][0]).toBe(mockFetch.mock.calls[0][0]);
  });

  it('waits for a slow quota claim and forecast without spending the last slot twice', async () => {
    jest.useFakeTimers();
    try {
      jest.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms);
        return controller.signal;
      });
      mockFetch.mockImplementationOnce((_url, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        setTimeout(() => resolve({ ok: true, json: async () => makeForecastResponse() }), 10_000);
      })).mockResolvedValue({ ok: false, status: 429 });
      const result = fetchHourlyViaApi({ lat: 40.71, lon: -74.01, displayName: 'New York' }, 'metric');
      const loaded = expect(result).resolves.toMatchObject({ location: 'New York' });
      await jest.advanceTimersByTimeAsync(10_000);
      await loaded;
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not replay a timed-out forecast request', async () => {
    const expired = AbortSignal.abort(new DOMException('Timed out', 'TimeoutError'));
    jest.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(expired);
    mockFetch.mockRejectedValueOnce(expired.reason);
    await expect(fetchHourlyViaApi({ lat: 0, lon: 0, displayName: 'Test' }, 'metric')).rejects.toThrow('temporarily unavailable');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('limits gateway recovery to the remaining forecast budget', async () => {
    const timer = jest.spyOn(AbortSignal, 'timeout');
    const start = Date.now();
    mockFetch.mockImplementationOnce(async () => {
      jest.mocked(Date.now).mockReturnValue(start + 12_000);
      return { ok: false, status: 502 };
    });
    await fetchHourlyViaApi({ lat: 40.71, lon: -74.01, displayName: 'New York' }, 'metric');
    expect(timer.mock.calls).toEqual([[14_000], [2_000]]);
  });

  it.each([400, 429, 503])('respects a rejected request or Retry-After (%s)', async status => {
    mockFetch.mockResolvedValueOnce({ ok: false, status, headers: new Headers(status === 503 ? { 'Retry-After': '10' } : {}) });
    await expect(fetchHourlyViaApi({ lat: 0, lon: 0, displayName: 'Test' }, 'metric')).rejects.toThrow(status === 400 ? 'Check the location' : 'Please wait');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('stops after one recovery attempt when the forecast is still unavailable', async () => {
    const failure = { ok: false, status: 502 };
    mockFetch.mockResolvedValueOnce(failure).mockResolvedValueOnce(failure);
    await expect(fetchHourlyViaApi({ lat: 0, lon: 0, displayName: 'Test' }, 'metric')).rejects.toThrow('temporarily unavailable');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('loads only forecast data for Hourly and keeps the same local hours and model hints', async () => {
    const place = { lat: 40.71, lon: -74.01, displayName: 'New York', country: 'US' };
    const result = await fetchHourlyViaApi(place, 'metric');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetchPollenData).not.toHaveBeenCalled();
    const url = new URL(mockFetch.mock.calls[0][0], 'http://localhost');
    expect(url.pathname).toBe('/api/open-meteo/forecast');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      days: '3', country_code: 'US', temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm',
    });
    const full = await buildWeatherDataFromOpenMeteo(place.lat, place.lon, place.displayName, 'metric', place.country);
    expect(result.hourlyForecast).toHaveLength(48);
    expect(result.hourlyForecast).toEqual(full.hourlyForecast);
    expect(result.timezone).toEqual(full.timezone);
    expect(result.unit).toBe('°C');
  });

  it.each(['US', 'CA', undefined])('passes only the resolved country %s to the forecast proxy', async country => {
    await buildWeatherDataFromOpenMeteo(37.66, -121.87, 'Selected location', 'imperial', country);
    const call = mockFetch.mock.calls.find(([url]) => String(url).includes('/api/open-meteo/forecast'));
    expect(new URL(call![0], 'http://localhost').searchParams.get('country_code')).toBe(country ?? null);
  });
  it('uses each Pleasanton forecast date sunrise and sunset for clear hourly icons', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-05T00:00:00Z'));
    const forecast = makeForecastResponse();
    forecast.timezone = 'America/Los_Angeles';
    forecast.utc_offset_seconds = -7 * 3600;
    forecast.daily.time = ['2026-10-04', '2026-10-05'];
    forecast.daily.sunrise = ['2026-10-04T07:05', '2026-10-05T07:06'];
    forecast.daily.sunset = ['2026-10-04T18:45', '2026-10-05T18:43'];
    forecast.hourly.time = ['2026-10-04T18:00', '2026-10-04T18:45', '2026-10-04T19:00', '2026-10-05T00:00', '2026-10-05T07:00', '2026-10-05T07:06', '2026-10-05T08:00'];
    forecast.hourly.weather_code = forecast.hourly.time.map(() => 0);
    stubClientApiFetches(forecast);

    const result = await buildWeatherDataFromOpenMeteo(37.66, -121.87, 'Pleasanton', 'imperial', 'US');
    expect(result.hourlyForecast?.map(hour => hour.isDay)).toEqual([true, false, false, false, false, true, true]);
  });

  it.each([0, 1])('preserves provider daylight %s without solar events (polar locations)', async (flag) => {
    const forecast = makeForecastResponse();
    forecast.hourly.is_day = forecast.hourly.time.map(() => flag);
    forecast.daily.sunrise = [];
    forecast.daily.sunset = [];
    stubClientApiFetches(forecast);

    const result = await buildWeatherDataFromOpenMeteo(78.22, 15.65, 'Longyearbyen', 'metric', 'NO');
    expect(result.hourlyForecast).toHaveLength(48);
    expect(result.hourlyForecast?.every(hour => hour.isDay === (flag === 1))).toBe(true);
  });

  it('uses the provider daylight flag before solar-time fallback', async () => {
    const forecast = makeForecastResponse();
    forecast.hourly.time = ['2025-03-25T12:00'];
    forecast.hourly.is_day = [0];
    stubClientApiFetches(forecast);
    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');
    expect(result.hourlyForecast?.[0].isDay).toBe(false);
  });

  it('leaves daylight unknown when neither the flag nor valid solar times exist', async () => {
    const forecast = makeForecastResponse();
    forecast.hourly.is_day = forecast.hourly.time.map(() => null);
    forecast.daily.sunrise = ['invalid'];
    forecast.daily.sunset = [];
    stubClientApiFetches(forecast);
    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');
    expect(result.hourlyForecast?.every(hour => hour.isDay === undefined)).toBe(true);
  });

  it('should use same-origin Open-Meteo API proxies and pollen API', async () => {
    await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/open-meteo/forecast?'),
      expect.any(Object),
    );
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/open-meteo/air-quality?'),
      expect.any(Object),
    );
    expect(mockFetchOpenMeteoForecast).not.toHaveBeenCalled();
    expect(mockFetchPollenData).toHaveBeenCalledWith(40.71, -74.01);
  });

  it('should return WeatherData with correct current conditions', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(result.location).toBe('New York');
    expect(result.country).toBe('US');
    expect(result.temperature).toBe(55);
    expect(result.unit).toBe('°F');
    expect(result.condition).toBe('Clouds');
    expect(result.description).toBe('partly cloudy');
    expect(result.humidity).toBe(62);
  });

  it('should format wind data correctly', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(result.wind.speed).toBe(12.3);
    expect(result.wind.direction).toBe('SW'); // 225 degrees
    expect(result.wind.gust).toBe(18.7);
  });

  it('should format sunrise and sunset from ISO strings', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(result.sunrise).toBe('6:52 am');
    expect(result.sunset).toBe('7:15 pm');
  });

  it('should produce exactly 7 forecast days with correct temps', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(result.forecast).toHaveLength(7);
    expect(result.forecast[0].highTemp).toBe(60);
    expect(result.forecast[0].lowTemp).toBe(42);
  });

  it('should include AQI from air quality API', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(result.aqi).toBe(42);
    expect(result.aqiCategory).toBe('Good');
  });

  it('should build 48 hourly entries with temperature and conditions', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(result.hourlyForecast).toBeDefined();
    expect(result.hourlyForecast!.length).toBe(48);
    expect(result.hourlyForecast![0].temp).toBeDefined();
    expect(result.hourlyForecast![0].condition).toBe('Clouds');
    expect(result.hourlyForecast![0].precipChance).toBe(10);
    expect(result.hourlyForecast![0].windDirection).toBe('SW');
    expect(result.hourlyForecast![0].weatherCode).toBe(2);
  });

  it('preserves hazardous and missing condition codes for outdoor comparisons', async () => {
    const forecast = makeForecastResponse();
    forecast.hourly!.weather_code.fill(95);
    stubClientApiFetches(forecast);
    const storm = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');
    expect(storm.hourlyForecast![0].weatherCode).toBe(95);
    forecast.hourly!.weather_code = [];
    const missing = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');
    expect(missing.hourlyForecast!.every(hour => hour.weatherCode === null)).toBe(true);
  });

  it.each(['null', 'truncated'])('preserves %s hourly readings through the adapter and briefing, alongside real zeroes', async (missing) => {
    const forecast = makeForecastResponse();
    forecast.utc_offset_seconds = 0;
    forecast.timezone = 'UTC';
    forecast.hourly!.time = ['2025-03-25T14:00', '2025-03-25T15:00'];
    forecast.hourly!.temperature_2m = missing === 'null' ? [0, null] : [0];
    forecast.hourly!.precipitation_probability = missing === 'null' ? [0, null] : [0];
    stubClientApiFetches(forecast);

    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');
    expect(result.hourlyForecast?.[0]).toMatchObject({ temp: 0, precipChance: 0 });
    expect(result.hourlyForecast?.[1]).toMatchObject({ temp: null, precipChance: null });
    expect(getForecastBrief(result.hourlyForecast!, Date.now())).toMatchObject({ temperature: null, precipitation: null });
    expect(getForecastBrief(result.hourlyForecast!.slice(0, 1), Date.now())).toMatchObject({
      temperature: { low: 0, high: 0 }, precipitation: { low: 0, high: 0, trend: 'steady' },
    });
  });

  // Regression: hourly.time[] entries are tz-naive wall-clock strings in the
  // CITY's timezone. The window start must be selected using
  // utc_offset_seconds, not the runtime's timezone — previously a city far
  // from the viewer's timezone got a 48h strip starting hours in the past
  // (or future), regardless of the runner's TZ.
  it('should start the hourly window at the city-local current hour for remote timezones', async () => {
    // Tokyo: UTC+9. Freeze "now" at 05:00 UTC == 14:00 Tokyo wall clock.
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2025-03-25T05:00:00Z').getTime());

    const tokyoResponse = makeForecastResponse();
    tokyoResponse.utc_offset_seconds = 32400;
    tokyoResponse.timezone = 'Asia/Tokyo';
    tokyoResponse.timezone_abbreviation = 'JST';
    // Explicit naive wall-clock strings from Tokyo midnight, 72 hours.
    tokyoResponse.hourly.time = Array.from({ length: 72 }, (_, i) => {
      const day = 25 + Math.floor(i / 24);
      const hour = i % 24;
      return `2025-03-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00`;
    });
    stubClientApiFetches(tokyoResponse);

    const result = await buildWeatherDataFromOpenMeteo(
      35.68, 139.69, 'Tokyo', 'metric', 'JP'
    );

    // 05:00 UTC is 14:00 in Tokyo — the strip must start at the 2 PM slot.
    expect(result.hourlyForecast![0].time).toBe('2 PM');
    expect(result.hourlyForecast!.length).toBe(48);
    // dt must be a true UTC epoch for 14:00 JST (= 05:00 UTC), not runtime-local parse.
    expect(result.hourlyForecast![0].dt).toBe(
      Math.floor(new Date('2025-03-25T05:00:00Z').getTime() / 1000),
    );
    expect(result.timezone).toBe('Asia/Tokyo');
    expect(result.timezoneAbbreviation).toBe('JST');
  });

  // Regression: a Lisbon viewer looking at Pleasanton must get California
  // epochs on hourly dt so the "NOW" chip lands on local noon, not Lisbon evening.
  it('should emit UTC epochs for Pleasanton hours when utc_offset is Pacific', async () => {
    // Lisbon-ish "now": 2025-08-09T19:27:00Z (== 12:27 PM PDT).
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2025-08-09T19:27:00Z').getTime());

    const pleasanton = makeForecastResponse();
    pleasanton.utc_offset_seconds = -25200; // PDT
    pleasanton.timezone = 'America/Los_Angeles';
    pleasanton.timezone_abbreviation = 'PDT';
    pleasanton.hourly.time = Array.from({ length: 48 }, (_, i) => {
      const hour = i % 24;
      const day = 9 + Math.floor(i / 24);
      return `2025-08-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00`;
    });
    stubClientApiFetches(pleasanton);

    const result = await buildWeatherDataFromOpenMeteo(
      37.66, -121.87, 'Pleasanton', 'imperial', 'US'
    );

    // First slot should be 12 PM PDT wall clock.
    expect(result.hourlyForecast![0].time).toBe('12 PM');
    // 12:00 PDT = 19:00 UTC.
    expect(result.hourlyForecast![0].dt).toBe(
      Math.floor(new Date('2025-08-09T19:00:00Z').getTime() / 1000),
    );
  });

  // Regression: hourly visibility was fetched but never mapped, so the
  // Visibility card always showed "N/A" with a default "Clear" badge.
  it('should map current-hour visibility (meters) into day-0 details (miles)', async () => {
    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    // Fixture visibility is 10000 m for every hour -> 6.2 mi.
    expect(result.forecast[0].details?.visibility).toBe(6.2);
  });
});

describe('buildWeatherDataFromOpenMeteo (server runtime)', () => {
  beforeEach(() => {
    mockIsServerRuntime.mockReturnValue(true);
  });

  it('should call lib/open-meteo directly and derive pollen from AQ when Google key is absent', async () => {
    const aqWithPollen: OpenMeteoAirQualityResponse = {
      ...mockAirQualityData,
      hourly: {
        time: ['2025-03-25T14:00'],
        birch_pollen: [35],
        grass_pollen: [10],
        ragweed_pollen: [5],
      },
    };
    mockFetchOpenMeteoAirQuality.mockResolvedValue(aqWithPollen);

    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(mockFetchOpenMeteoForecast).toHaveBeenCalledWith(40.71, -74.01, {
      countryCode: 'US',
      forecastDays: 7,
      temperatureUnit: 'fahrenheit',
      windSpeedUnit: 'mph',
      precipitationUnit: 'inch',
    });
    expect(mockFetchOpenMeteoAirQuality).toHaveBeenCalledWith(40.71, -74.01);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockFetchPollenData).not.toHaveBeenCalled();
    expect(result.pollen.tree.Birch).toBe('Moderate');
    expect(result.pollen.grass.Grass).toBe('Low');
    expect(result.aqi).toBe(42);
  });

  it('should fetch pollen from lib on server when GOOGLE_POLLEN_API_KEY is set', async () => {
    process.env.GOOGLE_POLLEN_API_KEY = 'test-key';
    mockFetchPollenForLocation.mockResolvedValueOnce({
      tree: { Oak: 'High' },
      grass: { Grass: 'Low' },
      weed: { Ragweed: 'Moderate' },
      source: 'google',
    });

    const result = await buildWeatherDataFromOpenMeteo(
      40.71, -74.01, 'New York', 'imperial', 'US'
    );

    expect(mockFetchOpenMeteoForecast).toHaveBeenCalled();
    expect(mockFetchPollenForLocation).toHaveBeenCalledWith(40.71, -74.01);
    expect(mockFetchPollenData).not.toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.pollen).toEqual({
      tree: { Oak: 'High' },
      grass: { Grass: 'Low' },
      weed: { Ragweed: 'Moderate' },
    });
  });

  it('should pass metric unit options through to lib/open-meteo', async () => {
    await buildWeatherDataFromOpenMeteo(35.68, 139.69, 'Tokyo', 'metric', 'JP');

    expect(mockFetchOpenMeteoForecast).toHaveBeenCalledWith(35.68, 139.69, {
      countryCode: 'JP',
      forecastDays: 7,
      temperatureUnit: 'celsius',
      windSpeedUnit: 'kmh',
      precipitationUnit: 'mm',
    });
  });
});

describe('hourly window edge cases', () => {
  // Test 1: truncated hourly array yields a short strip
  it('should yield a short strip when the hourly array is truncated to 20 entries', async () => {
    // "now" frozen at 2025-03-25T14:00:00Z (set in beforeEach).
    // New York utc_offset_seconds: -18000 → city wall-clock "now" is 09:00.
    // Explicit naive strings T00:00..T19:00 (20 entries) are deterministic
    // regardless of runner timezone.
    // cityWallClockToEpoch('2025-03-25T09:00') = parse('2025-03-25T09:00Z') - (-18000000ms)
    //   = epoch of 09:00Z + 18000000ms = epoch of 14:00Z = nowMs → passes cutoff.
    // cityWallClockToEpoch('2025-03-25T08:00') = 13:00Z < 13:30Z → fails.
    // Therefore startIdx = 9, hourlyCount = min(20-9, 48) = 11.
    const response = makeForecastResponse();
    const count = 20;
    const explicitTimes = Array.from({ length: count }, (_, i) =>
      `2025-03-25T${String(i).padStart(2, '0')}:00`
    );
    response.hourly.time = explicitTimes;
    response.hourly.temperature_2m = response.hourly.temperature_2m.slice(0, count);
    response.hourly.apparent_temperature = response.hourly.apparent_temperature.slice(0, count);
    response.hourly.relative_humidity_2m = response.hourly.relative_humidity_2m.slice(0, count);
    response.hourly.weather_code = response.hourly.weather_code.slice(0, count);
    response.hourly.wind_speed_10m = response.hourly.wind_speed_10m.slice(0, count);
    response.hourly.wind_direction_10m = response.hourly.wind_direction_10m.slice(0, count);
    response.hourly.uv_index = response.hourly.uv_index.slice(0, count);
    response.hourly.visibility = response.hourly.visibility.slice(0, count);
    response.hourly.precipitation = response.hourly.precipitation.slice(0, count);
    response.hourly.precipitation_probability = response.hourly.precipitation_probability.slice(0, count);
    stubClientApiFetches(response);

    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');

    expect(result.hourlyForecast!.length).toBe(11);
    expect(result.hourlyForecast![0].time).toBe('9 AM');
  });

  // Test 2: missing utc_offset_seconds falls back to UTC interpretation
  it('should treat naive strings as UTC when utc_offset_seconds is missing', async () => {
    // "now" frozen at 2025-03-25T14:00:00Z.
    // utc_offset_seconds = undefined → utcOffsetMs = 0 → naive strings read as UTC.
    // Cutoff = 13:30Z → first entry >= 13:30Z is T14:00 at index 14.
    // hourlyCount = min(72-14, 48) = 48.
    const response = makeForecastResponse();
    const count = 72;
    (response as unknown as Record<string, unknown>).utc_offset_seconds = undefined;
    const explicitTimes = Array.from({ length: count }, (_, i) => {
      const day = 25 + Math.floor(i / 24);
      const hour = i % 24;
      return `2025-03-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00`;
    });
    response.hourly.time = explicitTimes;
    response.hourly.temperature_2m = Array.from({ length: count }, () => 55);
    response.hourly.apparent_temperature = Array.from({ length: count }, () => 52);
    response.hourly.relative_humidity_2m = Array.from({ length: count }, () => 65);
    response.hourly.weather_code = Array.from({ length: count }, () => 2);
    response.hourly.wind_speed_10m = Array.from({ length: count }, () => 8);
    response.hourly.wind_direction_10m = Array.from({ length: count }, () => 225);
    response.hourly.uv_index = Array.from({ length: count }, () => 3);
    response.hourly.visibility = Array.from({ length: count }, () => 10000);
    response.hourly.precipitation = Array.from({ length: count }, () => 0);
    response.hourly.precipitation_probability = Array.from({ length: count }, () => 10);
    stubClientApiFetches(response);

    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');

    expect(result.hourlyForecast![0].time).toBe('2 PM');
    expect(result.hourlyForecast!.length).toBe(48);
  });

  // Test 3: all-past hourly data falls back to the array start (stale strip)
  it('should fall back to the array start when all hourly entries are in the past', async () => {
    // Characterizes the fallback: an entirely-stale response renders
    // from the array start rather than returning an empty strip.
    // "now" frozen at 2025-03-25T14:00:00Z. All 168 naive strings are from
    // the previous week (2025-03-18..2025-03-24). No entry passes the cutoff,
    // so the for-loop never breaks and startIdx stays 0.
    const response = makeForecastResponse();
    const count = 168;
    const staleTimes = Array.from({ length: count }, (_, i) => {
      const dayOffset = Math.floor(i / 24); // 0..6
      const day = 18 + dayOffset;           // 18..24
      const hour = i % 24;
      return `2025-03-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00`;
    });
    response.hourly.time = staleTimes;
    // other arrays keep their 168-entry defaults from makeForecastResponse()
    stubClientApiFetches(response);

    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');

    expect(result.hourlyForecast!.length).toBe(48);
    expect(result.hourlyForecast![0].time).toBe('12 AM');
  });

  // Test 4: empty hourly time array yields an empty strip
  it('should yield an empty hourlyForecast and not throw when hourly.time is empty', async () => {
    const response = makeForecastResponse();
    response.hourly.time = [];
    response.hourly.temperature_2m = [];
    response.hourly.apparent_temperature = [];
    response.hourly.relative_humidity_2m = [];
    response.hourly.weather_code = [];
    response.hourly.wind_speed_10m = [];
    response.hourly.wind_direction_10m = [];
    response.hourly.uv_index = [];
    response.hourly.visibility = [];
    response.hourly.precipitation = [];
    response.hourly.precipitation_probability = [];
    stubClientApiFetches(response);

    const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial', 'US');

    expect(result.hourlyForecast).toEqual([]);
    // Daily forecast is processed independently and must still be intact.
    expect(result.forecast).toHaveLength(7);
  });
});

it.each([
  ['GB', 'imperial', '30.08 in'],
  ['US', 'metric', '1019 hPa'],
] as const)('uses selected pressure units for %s in %s', async (country, units, expected) => {
  const result = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'Test', units, country);
  expect(result.pressure).toBe(expected);
  expect(result.forecast[0].details?.pressure).toBeUndefined();
});

it.each([
  ['imperial', '30.09 in'],
  ['metric', '1019 hPa'],
] as const)('uses local daily means and preserves gaps in %s', async (units, expected) => {
  const data = makeForecastResponse();
  data.daily.relative_humidity_2m_mean = [0, 66, 75.6, null, 119];
  data.daily.surface_pressure_mean = [null, 1000, 1019, 0, -1];
  data.daily.weather_code[1] = Number.NaN;
  stubClientApiFetches(data);
  const { forecast } = await buildWeatherDataFromOpenMeteo(40, -74, 'Test', units, 'US');
  expect(forecast[0].details).toMatchObject({ humidity: 0, pressure: undefined });
  expect(forecast[1].date).toBe(data.daily.time[2]);
  expect(forecast[1].details).toMatchObject({ humidity: 76, pressure: expected });
  for (const row of forecast.slice(2)) {
    expect(row.details).toMatchObject({ humidity: undefined, pressure: undefined });
  }
});

it('does not substitute observations or zeroes for unavailable daily metrics', async () => {
  const response = makeForecastResponse();
  response.daily.precipitation_probability_max = [];
  response.daily.wind_speed_10m_max = [];
  response.daily.uv_index_max = [];
  stubClientApiFetches(response);
  const result = await buildWeatherDataFromOpenMeteo(40, -74, 'Test', 'imperial', 'US');
  expect(result.forecast[1].details).toMatchObject({
    humidity: undefined, cloudCover: undefined, pressure: undefined,
    precipitationChance: undefined, windSpeed: undefined, uvIndex: undefined,
  });
});

it('returns only supplied complete daily forecasts and preserves real zeroes', async () => {
  const response = makeForecastResponse();
  response.daily.time = ['2025-03-25', '2025-03-26'];
  response.daily.temperature_2m_max = [0];
  response.daily.temperature_2m_min = [-5];
  response.daily.precipitation_probability_max = [0];
  stubClientApiFetches(response);
  const result = await buildWeatherDataFromOpenMeteo(40, -74, 'Test', 'metric', 'US');
  expect(result.forecast).toHaveLength(1);
  expect(result.forecast[0].highTemp).toBe(0);
  expect(result.forecast[0].details?.precipitationChance).toBe(0);
});

it('preserves each daily sunrise and sunset rather than repeating today', async () => {
  const result = await buildWeatherDataFromOpenMeteo(40, -74, 'Test', 'imperial', 'US');
  expect(result.forecast[1].sunrise).toBe('6:50 am');
  expect(result.forecast[1].sunset).toBe('7:16 pm');
});

it('uses supplied Moon enrichment without inventing a client moonset', async () => {
  const without = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial');
  expect(without.moonPhase).toBeNull();
  const forecast = makeForecastResponse();
  forecast.moonPhase = { phase: 'Full Moon', illumination: 99, emoji: '🌕', phaseAngle: 180, nextMoonset: 'Nov 1, 7:00 AM EST', nextFullMoon: 'Nov 25', timeZone: 'America/New_York', observingNight: 'Observing night of Oct 31' };
  stubClientApiFetches(forecast);
  const enriched = await buildWeatherDataFromOpenMeteo(40.71, -74.01, 'New York', 'imperial');
  expect(enriched.moonPhase).toEqual(forecast.moonPhase);
});
