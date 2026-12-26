'use client';

import { parseCoordinateLabel } from '@/lib/utils/coordinates';
import { useRemoteData } from '@/hooks/useRemoteData';
import type { WeatherData } from '@/lib/types';
import type { HubUserLocation } from '@/lib/home/hub-utils';

type Coords = { lat: number; lon: number; country?: string; timezone?: string };

/** Resolved labels change rarely; an hour is plenty and bounds the memory. */
const GEOCODE_CACHE_TTL_MS = 60 * 60 * 1000;

/**
 * Resolve lat/lon for the home hub even when the weather cache stripped
 * coordinates.
 *
 * The module-scope geocode Map this used to keep is now the shared cache in
 * useRemoteData, which also brings the cancellation this hook only approximated
 * with a `cancelled` flag — the request itself was never aborted.
 */
export function useHubLocation(weather: WeatherData | null): HubUserLocation | null {
  const label = weather?.location?.trim() ?? null;
  const lat = weather?.coordinates?.lat;
  const lon = weather?.coordinates?.lon;
  const hasCoords = lat != null && lon != null;

  const point = label ? parseCoordinateLabel(label) : undefined;
  const { data: geocoded } = useRemoteData<(Coords & { query: string }) | null>({
    // Only geocode when the weather payload arrived without coordinates.
    key: label && !hasCoords && point === undefined ? `geocode:${label.toLowerCase().trim()}` : null,
    cacheTtlMs: GEOCODE_CACHE_TTL_MS,
    fetcher: async (signal) => {
      const res = await fetch(
        `/api/weather/geocoding?q=${encodeURIComponent(label ?? '')}&limit=1`,
        { signal },
      );
      // Throw rather than return null: a rejected load is not cached, so a
      // transient geocoding failure doesn't blank the hub's coordinates for the
      // full hour. Only a genuine no-result is cached as null.
      if (!res.ok) throw new Error(`geocoding failed: ${res.status}`);

      const body = (await res.json()) as
        | Array<Partial<Coords>>
        | Partial<Coords>;
      const first = Array.isArray(body) ? body[0] : body;
      if (first?.lat == null || first?.lon == null) return null;

      // Warning Center uses this same cache key and checks the result's label.
      return { lat: first.lat, lon: first.lon, country: first.country, timezone: first.timezone, query: (label ?? '').toLowerCase() };
    },
  });

  if (!label) return null;

  const coords: Coords | null = hasCoords ? { lat, lon } : point === undefined
    ? (geocoded?.query === label.toLowerCase() ? geocoded : null)
    : point;
  if (!coords) return null;

  return {
    lat: coords.lat,
    lon: coords.lon,
    locationLabel: label,
    country: weather?.country ?? '',
  };
}
