/**
 * Open-Meteo Adapter
 *
 * Transforms Open-Meteo API responses into the app's WeatherData interface.
 *
 * Server: fetch upstream via lib/open-meteo (no HTTP self-proxy).
 * Client: fetch same-origin /api/open-meteo/* (CSP-safe; rate-limited).
 */

import type { WeatherData } from '../types';
import type { UnitSystem } from '@/lib/preferences/resolve';
import type { GeocodedLocation } from './weather-geocoding';
import type {
  OpenMeteoAirQualityResponse,
  OpenMeteoForecastResponse,
} from '@/lib/open-meteo-types';
import {
  fetchOpenMeteoAirQuality,
  fetchOpenMeteoForecast,
} from '@/lib/open-meteo';
import {
  mapOpenMeteoPollenHourly,
  openMeteoLocalTimeToEpoch,
} from '@/lib/pollen/open-meteo-pollen';
import { normalizePollenCategories } from '@/lib/pollen/normalize-pollen-categories';
import { isServerRuntime } from '@/lib/runtime-env';
import { getAQIDescription } from '@/lib/air-quality-utils';
import { getWMODescription, getWMOCondition } from '../wmo-codes';
import {
  formatPressureByRegion,
  getCompassDirection,
  getApiUrl,
} from './weather-utils';
import { fetchPollenData } from './weather-forecast';

/** Format Open-Meteo city wall-clock hour ("…T14:00") as "2 PM" without runtime TZ. */
function formatHourlyLabel(naiveLocalTime: string): string {
  const timePart = naiveLocalTime.split('T')[1];
  if (!timePart) return 'N/A';
  const hours = parseInt(timePart.split(':')[0] ?? '', 10);
  if (Number.isNaN(hours)) return 'N/A';
  const h12 = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  return `${h12} ${ampm}`;
}

type PollenPayload = WeatherData['pollen'];

/** Provider daylight handles polar days/nights; older responses can use local solar times. */
function hourlyDaylight(forecast: OpenMeteoForecastResponse, index: number): boolean | undefined {
  const flag = forecast.hourly?.is_day?.[index];
  if (flag === 0 || flag === 1) return flag === 1;

  const hour = forecast.hourly?.time[index];
  if (!hour) return undefined;
  const dayIndex = forecast.daily?.time.indexOf(hour.slice(0, 10)) ?? -1;
  const sunrise = forecast.daily?.sunrise?.[dayIndex];
  const sunset = forecast.daily?.sunset?.[dayIndex];
  if (!sunrise || !sunset) return undefined;

  // All three timestamps are wall-clock times in the forecast location. Use
  // the same offset so neither comparison depends on the browser timezone.
  const offset = forecast.utc_offset_seconds ?? 0;
  const hourMs = openMeteoLocalTimeToEpoch(hour, offset);
  const sunriseMs = openMeteoLocalTimeToEpoch(sunrise, offset);
  const sunsetMs = openMeteoLocalTimeToEpoch(sunset, offset);
  if (![hourMs, sunriseMs, sunsetMs].every(Number.isFinite) || sunriseMs >= sunsetMs) return undefined;
  return hourMs >= sunriseMs && hourMs < sunsetMs;
}

const UNAVAILABLE_POLLEN: PollenPayload = {
  tree: { Tree: 'Unavailable' },
  grass: { Grass: 'Unavailable' },
  weed: { Weed: 'Unavailable' },
};

/** Map WMO codes to the app's legacy WeatherData condition labels. */
function wmoCodeToConditionLabel(code: number): string {
  const condition = getWMOCondition(code);
  switch (condition) {
    case 'sunny': return 'Clear';
    case 'cloudy': return 'Clouds';
    case 'rainy': return 'Rain';
    case 'snowy': return 'Snow';
    default: return 'Clear';
  }
}

function roundAvailable(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : undefined;
}

function formatISOTimeToDisplay(isoString: string): string {
  const timePart = isoString.split('T')[1];
  if (!timePart) return 'N/A';
  const [hoursStr, minutesStr] = timePart.split(':');
  const hours = parseInt(hoursStr, 10);
  const minutes = parseInt(minutesStr, 10);
  if (isNaN(hours) || isNaN(minutes)) return 'N/A';
  const displayHours = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  const ampm = hours >= 12 ? 'pm' : 'am';
  const paddedMinutes = minutes.toString().padStart(2, '0');
  return `${displayHours}:${paddedMinutes} ${ampm}`;
}

function pollenFromAirQuality(
  airQuality: OpenMeteoAirQualityResponse | null,
): PollenPayload {
  if (!airQuality) return UNAVAILABLE_POLLEN;

  const mapped = mapOpenMeteoPollenHourly(
    airQuality.hourly,
    airQuality.utc_offset_seconds,
  );

  if (mapped.source !== 'open-meteo') {
    return {
      tree: mapped.tree,
      grass: mapped.grass,
      weed: mapped.weed,
    };
  }

  return normalizePollenCategories(mapped.tree, mapped.grass, mapped.weed);
}

export type HourlyWeather = Pick<WeatherData, 'location' | 'coordinates' | 'timezone' | 'unit' | 'hourlyForecast'>;

async function fetchForecastViaApi(
  lat: number,
  lon: number,
  units: UnitSystem,
  days: number,
  countryCode?: string,
): Promise<OpenMeteoForecastResponse> {
  const forecastQuery = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    days: String(days),
    temperature_unit: units === 'metric' ? 'celsius' : 'fahrenheit',
    wind_speed_unit: units === 'metric' ? 'kmh' : 'mph',
    precipitation_unit: units === 'metric' ? 'mm' : 'inch',
  });
  if (countryCode) forecastQuery.set('country_code', countryCode);

  const url = getApiUrl(`/api/open-meteo/forecast?${forecastQuery.toString()}`);
  // The server may need 4s for the quota claim and 8.5s for the forecast.
  // Give the first request the full budget. An abort cannot undo its claim.
  const budgetMs = 14_000;
  const deadline = Date.now() + budgetMs;
  for (const limit of [budgetMs, 4500]) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const signal = AbortSignal.timeout(Math.min(limit, remaining));
    let response: Response;
    try {
      response = await fetch(url, { priority: 'high', signal });
    } catch (error) {
      if (signal.aborted) break;
      if (error instanceof TypeError) continue;
      throw error;
    }
    if (response.ok) return response.json();
    if (response.status === 429 || response.headers?.has('retry-after')) {
      throw new Error('The weather service is busy. Please wait before trying again.');
    }
    if (![502, 503, 504].includes(response.status)) {
      throw new Error('Unable to load this forecast. Check the location and try again.');
    }
    await response.body?.cancel().catch(() => {});
  }
  throw new Error('The forecast is temporarily unavailable. Please try again.');
}

/** Hourly needs at most three local calendar days to fill a rolling 48-hour window. */
export async function fetchHourlyViaApi(
  { lat, lon, displayName, country }: GeocodedLocation,
  units: UnitSystem,
): Promise<HourlyWeather> {
  const forecast = await fetchForecastViaApi(lat, lon, units, 3, country);
  return {
    location: displayName,
    coordinates: { lat, lon },
    unit: units === 'metric' ? '°C' : '°F',
    timezone: forecast.timezone,
    hourlyForecast: buildHourlyWindow(forecast).hourlyForecast,
  };
}

async function fetchAirQualityViaApi(lat: number, lon: number): Promise<OpenMeteoAirQualityResponse | null> {
  try {
    const response = await fetch(getApiUrl(`/api/open-meteo/air-quality?lat=${lat}&lon=${lon}`), {
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function buildWeatherDataFromOpenMeteo(
  lat: number,
  lon: number,
  displayName: string,
  unitSystem: 'metric' | 'imperial',
  countryCode?: string,
  onForecast?: (weather: WeatherData) => void,
): Promise<WeatherData> {
  const resolvedCountry = countryCode || 'US';
  const temperatureUnit = unitSystem === 'metric' ? 'celsius' as const : 'fahrenheit' as const;
  const windSpeedUnit = unitSystem === 'metric' ? 'kmh' as const : 'mph' as const;
  const precipitationUnit = unitSystem === 'metric' ? 'mm' as const : 'inch' as const;
  const onServer = isServerRuntime();

  // Client keeps same-origin /api/weather/pollen (CSP + rate limit).
  // Server with Google key calls lib directly — no HTTP self-proxy.
  // Server without Google: derive pollen from the AQ payload after it returns.
  const pollenPromise = !onServer
    ? fetchPollenData(lat, lon)
    : process.env.GOOGLE_POLLEN_API_KEY
      ? import('@/lib/pollen/fetch-pollen')
          .then(({ fetchPollenForLocation }) => fetchPollenForLocation(lat, lon))
          .then(({ tree, grass, weed }) => ({ tree, grass, weed }))
      : null;

  const airQualityPromise = onServer
    ? fetchOpenMeteoAirQuality(lat, lon).catch(() => null)
    : fetchAirQualityViaApi(lat, lon);
  const forecast = onServer
    ? await fetchOpenMeteoForecast(lat, lon, {
        countryCode, forecastDays: 7, temperatureUnit, windSpeedUnit, precipitationUnit,
      })
    : await fetchForecastViaApi(lat, lon, unitSystem, 7, countryCode);

  const current = forecast.current;
  const daily = forecast.daily;

  const temperature = Math.round(current?.temperature_2m ?? 0);
  const unit = unitSystem === 'imperial' ? '°F' : '°C';
  const weatherCode = current?.weather_code ?? 0;
  const condition = wmoCodeToConditionLabel(weatherCode);
  const description = getWMODescription(weatherCode).toLowerCase();

  const windSpeed = current?.wind_speed_10m ?? 0;
  const windDirection = current?.wind_direction_10m != null
    ? getCompassDirection(current.wind_direction_10m)
    : undefined;
  const windGust = current?.wind_gusts_10m;

  const pressureHPa = current?.surface_pressure ?? 1013;
  const pressure = formatPressureByRegion(pressureHPa, resolvedCountry, unitSystem === 'metric' ? 'hPa' : 'inHg');

  const sunrise = daily?.sunrise?.[0]
    ? formatISOTimeToDisplay(daily.sunrise[0])
    : 'N/A';
  const sunset = daily?.sunset?.[0]
    ? formatISOTimeToDisplay(daily.sunset[0])
    : 'N/A';

  const uvIndex = Math.round(current?.uv_index ?? 0);
  let moonPhase = forecast.moonPhase ?? null;
  if (onServer) {
    try {
      // Keep the astronomy engine out of the initial forecast client bundle.
      const { getForecastMoonInfo } = await import('./forecast-moon');
      moonPhase = getForecastMoonInfo(lat, lon, forecast.timezone);
    } catch { console.warn('[forecast] Optional Moon calculation unavailable'); }
  }

  // Build 7-day forecast
  const forecastDays: WeatherData['forecast'] = [];
  if (daily?.time) {
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
    const count = Math.min(daily.time.length, 7);
    for (let i = 0; i < count; i++) {
      const high = daily.temperature_2m_max?.[i];
      const low = daily.temperature_2m_min?.[i];
      const code = daily.weather_code?.[i];
      if (typeof high !== 'number' || !Number.isFinite(high) ||
          typeof low !== 'number' || !Number.isFinite(low) ||
          typeof code !== 'number' || !Number.isFinite(code)) continue;
      const dayDate = new Date(daily.time[i] + 'T12:00:00');
      const dayName = Number.isNaN(dayDate.getTime()) ? 'Invalid Date' : weekday.format(dayDate);
      const dayWeatherCode = daily.weather_code?.[i] ?? 0;
      // Keep the provider's local-day boundaries and original index after skipped dates.
      const humidity = daily.relative_humidity_2m_mean?.[i];
      const pressureMean = daily.surface_pressure_mean?.[i];
      forecastDays.push({
        day: dayName,
        date: daily.time[i],
        sunrise: daily.sunrise?.[i] ? formatISOTimeToDisplay(daily.sunrise[i]) : undefined,
        sunset: daily.sunset?.[i] ? formatISOTimeToDisplay(daily.sunset[i]) : undefined,
        highTemp: Math.round(high),
        lowTemp: Math.round(low),
        condition: wmoCodeToConditionLabel(dayWeatherCode),
        description: getWMODescription(dayWeatherCode).toLowerCase(),
        details: {
          humidity: humidity != null && humidity >= 0 && humidity <= 100 ? Math.round(humidity) : undefined,
          windSpeed: roundAvailable(daily.wind_speed_10m_max?.[i]),
          windDirection: undefined,
          pressure: pressureMean != null && Number.isFinite(pressureMean) && pressureMean > 0
            ? formatPressureByRegion(pressureMean, resolvedCountry, unitSystem === 'metric' ? 'hPa' : 'inHg')
            : undefined,
          cloudCover: undefined,
          precipitationChance: roundAvailable(daily.precipitation_probability_max?.[i]),
          visibility: undefined,
          uvIndex: roundAvailable(daily.uv_index_max?.[i]),
        },
        hourlyForecast: [],
      });
    }
  }

  const { hourlyForecast, startIdx } = buildHourlyWindow(forecast);
  const hourly = forecast.hourly;
  if (hourly?.time?.length) {
    // Surface the current-hour visibility on day 0. Open-Meteo reports
    // visibility in meters; the Visibility card renders miles. Without this
    // the card always showed "N/A" with a default-driven "Clear" badge,
    // even in dense fog — the data was fetched and discarded.
    const visibilityMeters = hourly.visibility?.[startIdx];
    const day0Details = forecastDays[0]?.details;
    if (visibilityMeters != null && day0Details && forecastDays[0].date === daily?.time?.[0]) {
      day0Details.visibility =
        Math.round((visibilityMeters / 1609.34) * 10) / 10;
    }
  }

  const readings = {
    currentDate: current?.time?.split('T')[0] ?? daily?.time?.[0],
    location: displayName,
    country: resolvedCountry,
    temperature,
    unit,
    condition,
    description,
    humidity: current?.relative_humidity_2m ?? 0,
    wind: { speed: windSpeed, direction: windDirection, gust: windGust },
    pressure,
    sunrise,
    sunset,
    timezone: forecast.timezone,
    timezoneAbbreviation: forecast.timezone_abbreviation,
    utcOffsetSeconds: forecast.utc_offset_seconds,
    coordinates: { lat, lon },
    forecast: forecastDays,
    moonPhase,
    uvIndex,
    hourlyForecast,
  };

  // Render the forecast as soon as it is usable. Only the completed result
  // is returned to the session cache, so pending readings never persist.
  if (onForecast && forecastDays.length) {
    onForecast({
      ...readings, environmentPending: true, aqi: null,
      pollen: { tree: {}, grass: {}, weed: {} },
    });
  }
  const [airQuality, pollen] = await Promise.all([airQualityPromise, pollenPromise]);
  const aqi = airQuality?.current?.us_aqi ?? null;
  return {
    ...readings,
    aqi,
    aqiCategory: aqi == null ? undefined : getAQIDescription(aqi),
    pollen: pollen ?? pollenFromAirQuality(airQuality),
  };
}

function buildHourlyWindow(forecast: OpenMeteoForecastResponse) {
  // Build hourly forecast (48 hours forward from now) from Open-Meteo hourly arrays
  // Open-Meteo returns hourly data starting at midnight — find the current hour first
  const hourlyForecast: WeatherData['hourlyForecast'] = [];
  const hourly = forecast.hourly;
  let startIdx = 0;
  if (hourly?.time && hourly.time.length > 0) {
    const nowMs = Date.now();

    // hourly.time[] entries are tz-naive wall-clock strings in the CITY's
    // timezone (timezone=auto), e.g. "2026-06-09T14:00". Parsing them with
    // new Date() interprets them in the RUNTIME's timezone, which shifts the
    // window by the viewer<->city offset (a Tokyo lookup from New York
    // started ~13h in the past). Convert each entry to a true epoch using
    // utc_offset_seconds from the same response instead.
    const utcOffsetSeconds = forecast.utc_offset_seconds ?? 0;

    // Find the first hourly entry at or after the current time
    for (let i = 0; i < hourly.time.length; i++) {
      if (openMeteoLocalTimeToEpoch(hourly.time[i], utcOffsetSeconds) >= nowMs - 30 * 60 * 1000) {
        startIdx = i;
        break;
      }
    }

    const hourlyCount = Math.min(hourly.time.length - startIdx, 48);
    for (let j = 0; j < hourlyCount; j++) {
      const i = startIdx + j;
      const hourTime = hourly.time[i];
      // dt must be a true UTC epoch so client "NOW" highlighting works for
      // remote cities (Lisbon viewer looking at Pleasanton, etc.).
      const dt = Math.floor(
        openMeteoLocalTimeToEpoch(hourTime, utcOffsetSeconds) / 1000,
      );
      const timeString = formatHourlyLabel(hourTime);

      const hourWeatherCode = hourly.weather_code?.[i] ?? 0;
      const temperature = hourly.temperature_2m?.[i];
      const precipitationChance = hourly.precipitation_probability?.[i];

      hourlyForecast.push({
        dt,
        time: timeString,
        weatherCode: typeof hourly.weather_code?.[i] === 'number' && Number.isFinite(hourly.weather_code[i]) ? hourly.weather_code[i] : null,
        temp: typeof temperature === 'number' && Number.isFinite(temperature) ? Math.round(temperature) : null,
        feelsLike: hourly.apparent_temperature?.[i],
        condition: wmoCodeToConditionLabel(hourWeatherCode),
        description: getWMODescription(hourWeatherCode).toLowerCase(),
        precipChance: typeof precipitationChance === 'number' && Number.isFinite(precipitationChance) && precipitationChance >= 0 && precipitationChance <= 100 ? Math.round(precipitationChance) : null,
        windSpeed: hourly.wind_speed_10m?.[i],
        windDirection: hourly.wind_direction_10m?.[i] != null
          ? getCompassDirection(hourly.wind_direction_10m[i])
          : undefined,
        humidity: hourly.relative_humidity_2m?.[i],
        uvIndex: hourly.uv_index?.[i] != null ? Math.round(hourly.uv_index[i]) : undefined,
        icon: undefined,
        isDay: hourlyDaylight(forecast, i),
      });
    }
  }
  return { hourlyForecast, startIdx };
}
