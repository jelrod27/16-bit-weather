/**
 * Open-Meteo Service Layer
 *
 * Server-side fetch functions for the Open-Meteo Forecast and Air Quality APIs.
 * All functions return typed responses. No API key required.
 */

import { openMeteoRequest } from '@/lib/weather/open-meteo-endpoint';
import { createWeatherCache } from '@/lib/cache/weather-cache';
import { requestWithBackoff } from '@/lib/weather/open-meteo-backoff';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import { isInConus } from '@/lib/geo/point-in-polygon';
import {
  applyNbmForecastTemperatures,
  NBM_DAILY_TEMPERATURES,
  NBM_HOURLY_TEMPERATURES,
} from '@/lib/weather/open-meteo-temperature-source';
import type { OpenMeteoForecastResponse, OpenMeteoAirQualityResponse } from '@/lib/open-meteo-types';

const FORECAST_BASE = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_BASE = 'https://air-quality-api.open-meteo.com/v1/air-quality';

/** Eight current variables + one hourly variable, one place, requested on demand.
 * No daily forecast, NBM request, astronomy, or background polling. */
export async function fetchOpenMeteoSky(lat: number, lon: number): Promise<{ body: unknown; providerReceivedAt: number | null }> {
  const url = new URL(FORECAST_BASE);
  url.search = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), timezone: 'auto', timeformat: 'unixtime',
    current: 'cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,is_day,precipitation,weather_code,visibility',
    hourly: 'cloud_cover', forecast_hours: '3', precipitation_unit: 'mm',
  }).toString();
  const response = await requestWithBackoff(String(url), () => fetchWithTimeout(...openMeteoRequest(url, {
    timeoutMs: 8000, maxRetries: 0, cache: 'no-store',
    headers: { 'User-Agent': '16-Bit-Weather/read-your-sky' },
  })));
  if (!response.ok) throw new Error(`Sky provider returned ${response.status}`);
  const date = Date.parse(response.headers.get('date') ?? '');
  return { body: await response.json(), providerReceivedAt: Number.isFinite(date) ? date : null };
}

interface PrecipitationHistory {
  utc_offset_seconds: number;
  current: { precipitation: number; temperature_2m: number };
  hourly: { time: string[]; precipitation: number[]; temperature_2m: number[] };
  daily: { time: string[]; precipitation_sum: number[]; temperature_2m_max: number[] };
}

/** Request only the fields needed for local-day and rolling precipitation totals. */
export async function fetchPrecipitationHistory(lat: number, lon: number): Promise<PrecipitationHistory> {
  const url = new URL(FORECAST_BASE);
  url.search = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), timezone: 'auto',
    current: 'temperature_2m,precipitation', hourly: 'temperature_2m,precipitation',
    daily: 'temperature_2m_max,precipitation_sum', temperature_unit: 'fahrenheit',
    precipitation_unit: 'mm', past_days: '1', forecast_days: '1',
  }).toString();
  const response = await requestWithBackoff(String(url), () => fetchWithTimeout(...openMeteoRequest(url, {
    timeoutMs: 8000, maxRetries: 0,
    headers: { 'User-Agent': '16-Bit-Weather/precipitation-history' },
  })));
  if (!response.ok) throw new Error(`Open-Meteo Forecast API error ${response.status}: history unavailable`);
  return response.json();
}

/**
 * Fetch current conditions + hourly + daily forecast from Open-Meteo.
 * Uses imperial units (fahrenheit, mph, inch) by default to match the app's US-first approach.
 * Callers request their display units; forecasts require no second conversion.
 * Resolved mainland-US locations use NBM forecast temperatures with Best Match
 * for current conditions and ancillary metrics. See PRD-forecast-temperature-quality.
 */
export async function fetchOpenMeteoForecast(
  lat: number,
  lon: number,
  options?: {
    /** Resolved geocoding country, not a default inferred from units or language. */
    countryCode?: string;
    /** Bound the entire proxy request, including upstream retry delays. */
    signal?: AbortSignal;
    forecastDays?: number;
    pastDays?: number;
    temperatureUnit?: 'fahrenheit' | 'celsius';
    windSpeedUnit?: 'mph' | 'kmh' | 'ms' | 'kn';
    precipitationUnit?: 'inch' | 'mm';
    /** UTC is used by the weekly newsletter; interactive forecasts use local dates. */
    timeZone?: 'auto' | 'UTC';
    extraCurrentVars?: string[];
    extraHourlyVars?: string[];
  }
): Promise<OpenMeteoForecastResponse> {
  const {
    countryCode,
    forecastDays = 7,
    pastDays,
    temperatureUnit = 'fahrenheit',
    windSpeedUnit = 'mph',
    precipitationUnit = 'inch',
    timeZone = 'auto',
    extraCurrentVars = [],
    extraHourlyVars = [],
  } = options ?? {};

  const currentVars = [
    'temperature_2m',
    'relative_humidity_2m',
    'apparent_temperature',
    'is_day',
    'precipitation',
    'weather_code',
    'cloud_cover',
    'surface_pressure',
    'wind_speed_10m',
    'wind_direction_10m',
    'wind_gusts_10m',
    'uv_index',
    ...extraCurrentVars,
  ];

  const hourlyVars = [
    'is_day',
    'temperature_2m',
    'apparent_temperature',
    'relative_humidity_2m',
    'weather_code',
    'wind_speed_10m',
    'wind_direction_10m',
    'uv_index',
    'visibility',
    'precipitation',
    'precipitation_probability',
    ...extraHourlyVars,
  ];

  const dailyVars = [
    'weather_code',
    'temperature_2m_max',
    'temperature_2m_min',
    'apparent_temperature_max',
    'apparent_temperature_min',
    'sunrise',
    'sunset',
    'daylight_duration',
    'uv_index_max',
    'precipitation_sum',
    'precipitation_probability_max',
    'wind_speed_10m_max',
    'wind_gusts_10m_max',
  ];

  const url = new URL(FORECAST_BASE);
  url.searchParams.set('latitude', lat.toString());
  url.searchParams.set('longitude', lon.toString());
  url.searchParams.set('current', currentVars.join(','));
  url.searchParams.set('hourly', hourlyVars.join(','));
  url.searchParams.set('daily', dailyVars.join(','));
  url.searchParams.set('temperature_unit', temperatureUnit);
  url.searchParams.set('wind_speed_unit', windSpeedUnit);
  url.searchParams.set('precipitation_unit', precipitationUnit);
  url.searchParams.set('timezone', timeZone);
  url.searchParams.set('forecast_days', forecastDays.toString());
  if (pastDays != null && pastDays > 0) {
    url.searchParams.set('past_days', pastDays.toString());
  }

  const baseline = requestForecast(url, false, options?.signal);
  // Country plus bounds excludes Canada/Mexico, Alaska, Hawaii and territories.
  // Limit this policy to the displayed short-range forecast; history and longer
  // horizons keep the existing source until separately evaluated.
  if (countryCode?.toUpperCase() !== 'US' || !isInConus(lat, lon) ||
      (pastDays ?? 0) > 0 || forecastDays > 7) return baseline;

  const nbmUrl = new URL(url);
  nbmUrl.searchParams.set('models', 'ncep_nbm_conus');
  nbmUrl.searchParams.delete('current');
  nbmUrl.searchParams.set('hourly', NBM_HOURLY_TEMPERATURES.join(','));
  nbmUrl.searchParams.set('daily', NBM_DAILY_TEMPERATURES.join(','));
  // Optional request runs alongside Best Match. A slow or unavailable regional
  // model must not add a retry chain to the required weather request.
  const [base, nbm] = await Promise.all([
    baseline,
    requestForecast(nbmUrl, true, options?.signal).catch(() => null),
  ]);
  return applyNbmForecastTemperatures(base, nbm);
}

async function requestForecast(url: URL, optional: boolean, signal?: AbortSignal): Promise<OpenMeteoForecastResponse> {
  const response = await requestWithBackoff(String(url), () => fetchWithTimeout(...openMeteoRequest(url, {
    // The browser owns the one retry for interactive loads. Never multiply
    // attempts at both layers or retry a provider quota refusal here.
    signal,
    timeoutMs: optional ? 3000 : 8000,
    retryOnRateLimit: false,
    ...(optional || signal ? { maxRetries: 0 } : {}),
    headers: { 'User-Agent': '16-Bit-Weather/open-meteo' },
  })));
  if (!response.ok) {
    const text = process.env.OPEN_METEO_API_KEY ? 'provider unavailable' : await response.text().catch(() => '');
    throw new Error(
      `Open-Meteo Forecast API error ${response.status}: ${text}`
    );
  }

  return response.json() as Promise<OpenMeteoForecastResponse>;
}

const airQuality = createWeatherCache<OpenMeteoAirQualityResponse>({
  name: 'cams', ttlMs: 300_000, maxEntries: 100,
});

/**
 * Fetch current air quality data from Open-Meteo.
 * Returns US EPA AQI composite plus individual pollutant concentrations.
 */
export function fetchOpenMeteoAirQuality(lat: number, lon: number): Promise<OpenMeteoAirQualityResponse> {
  // Both routes deduct this five-minute server window from their edge TTL.
  return airQuality.load(`${lat},${lon}`, () => requestAirQuality(lat, lon),
    data => Number.isFinite(data.current?.us_aqi) && !!data.hourly?.time?.length);
}

async function requestAirQuality(
  lat: number,
  lon: number
): Promise<OpenMeteoAirQualityResponse> {
  const url = new URL(AIR_QUALITY_BASE);
  url.searchParams.set('latitude', lat.toString());
  url.searchParams.set('longitude', lon.toString());
  url.searchParams.set(
    'current',
    [
      'us_aqi',
      'pm10',
      'pm2_5',
      'carbon_monoxide',
      'nitrogen_dioxide',
      'sulphur_dioxide',
      'ozone',
      'dust',
      'uv_index',
    ].join(',')
  );
  // CAMS European pollen (grains/m³). Null outside Europe / off-season.
  url.searchParams.set(
    'hourly',
    [
      'alder_pollen',
      'birch_pollen',
      'grass_pollen',
      'mugwort_pollen',
      'olive_pollen',
      'ragweed_pollen',
    ].join(','),
  );
  url.searchParams.set('forecast_days', '1');
  url.searchParams.set('timezone', 'auto');

  const response = await fetchWithTimeout(...openMeteoRequest(url, {
    timeoutMs: 8000, retryOnRateLimit: false,
    headers: { 'User-Agent': '16-Bit-Weather/open-meteo' },
  }));

  if (!response.ok) {
    const text = process.env.OPEN_METEO_API_KEY ? 'provider unavailable' : await response.text().catch(() => '');
    throw new Error(
      `Open-Meteo Air Quality API error ${response.status}: ${text}`
    );
  }

  return response.json() as Promise<OpenMeteoAirQualityResponse>;
}
