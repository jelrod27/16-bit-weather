/**
 * Weather Current Module
 *
 * Contains main functions for:
 * - Fetching current weather data
 * - Fetching weather by coordinates
 */

import type { WeatherData } from '../types';
import { parseLocationInput, geocodeLocation, reverseGeocodeLocation } from './weather-geocoding';
import type { UnitSystem } from '@/lib/preferences/resolve';
import type { GeocodedLocation } from './weather-geocoding';
import { buildWeatherDataFromOpenMeteo, fetchHourlyViaApi, type HourlyWeather } from './open-meteo-adapter';

async function resolveCoordinates(lat: number, lon: number, name?: string): Promise<GeocodedLocation> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error('Invalid coordinates');
  }

  // Preserve the requested point. Reverse lookup supplies the country for model selection.
  try {
    const place = await reverseGeocodeLocation(lat, lon);
    return { lat, lon, displayName: name || place.displayName, country: place.country };
  } catch (error) {
    console.warn('Reverse geocoding failed for coordinates:', error);
    return { lat, lon, displayName: name || 'Selected Location' };
  }
}

async function resolveWeatherInput(input: string): Promise<GeocodedLocation> {
  const coords = input.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  if (coords) return resolveCoordinates(Number(coords[1]), Number(coords[2]));
  return geocodeLocation(parseLocationInput(input));
}

export async function fetchHourlyWeather(input: string, units: UnitSystem): Promise<HourlyWeather> {
  return fetchHourlyViaApi(await resolveWeatherInput(input), units);
}

export async function fetchWeatherData(
  input: string | GeocodedLocation,
  units: UnitSystem = 'imperial',
  onForecast?: (weather: WeatherData) => void,
): Promise<WeatherData> {
  const { lat, lon, displayName, country } =
    typeof input === 'string' ? await resolveWeatherInput(input) : input;
  return buildWeatherDataFromOpenMeteo(lat, lon, displayName, units, country, onForecast);
}

export async function fetchWeatherByLocation(
  coords: string,
  units: UnitSystem = 'imperial',
  locationName?: string,
): Promise<WeatherData> {
  const [lat, lon] = coords.split(',').map(Number);
  const place = await resolveCoordinates(lat, lon, locationName);
  return buildWeatherDataFromOpenMeteo(lat, lon, place.displayName, units, place.country);
}
