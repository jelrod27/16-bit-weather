/**
 * Travel Corridors API Route
 *
 * Fetches weather data along major US interstate corridors using Open-Meteo,
 * scores driving conditions, and returns corridor severity data.
 */

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import {
  summarizeCorridor,
  getWorstCorridors,
  fetchWaypointDays,
  type WaypointWeather,
} from '@/lib/services/travel-corridor-service';
import { createWeatherCache } from '@/lib/cache/weather-cache';
import { corridorDeadline, ProviderBusyError, providerTimeout } from '@/lib/weather/open-meteo-backoff';
import interstateData from '@/public/data/us-interstates.json';
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

interface InterstateCorridorData {
  name: string;
  waypoints: number[][];
  path: number[][];
}

const corridors: InterstateCorridorData[] = interstateData.corridors;
const pointKey = (point: number[]): string => point.join(',');
const uniquePoints = [...new Map(corridors.flatMap(c =>
  c.waypoints.map(point => [pointKey(point), point] as const))).values()];

// Keep each multi-location URL small and retain the original order for scoring.
const BATCH_SIZE = 80;
const batches = createWeatherCache<{
  days: Array<Array<WaypointWeather | null>>;
  fetchedAt: number;
}>({ name: 'corridors', ttlMs: 30 * 60_000, maxEntries: 6 });

async function loadOutlook(day: number) {
  // The contiguous US crosses local midnight at 04–08 UTC. Split at
  // every possible rollover, but keep a fresh 30-minute batch across other
  // hour boundaries. Keep the CDN lifetime conservative at each hour.
  const startedAt = Date.now();
  const hour = Math.floor(startedAt / 3_600_000);
  const midnightWindow = hour % 24 < 4 ? 8 : Math.min(8, hour % 24);
  const dateKey = Math.floor((hour - midnightWindow) / 24) * 24 + midnightWindow;
  let fetchedAt = startedAt;
  let retryAt = 0;
  const samples = new Map<string, WaypointWeather | null>();
  // Shared work has its own deadline, independent of any one browser disconnect.
  const deadline = AbortSignal.timeout(15_000);
  for (let index = 0; index < uniquePoints.length; index += BATCH_SIZE) {
    const points = uniquePoints.slice(index, index + BATCH_SIZE);
    const key = `${dateKey}:${index}`;
    try {
      const batch = await batches.load(key, async () => {
        // Check after the weather cache, so valid samples remain available.
        retryAt = Math.max(retryAt, await corridorDeadline());
        if (Date.now() < retryAt) throw new ProviderBusyError(retryAt);
        deadline.throwIfAborted();
        const days = await fetchWaypointDays(points, [0, 1, 2], {
          requestSignal: deadline, userAgent: '16-Bit-Weather/travel-corridors',
        });
        return { days, fetchedAt: Date.now() };
      }, ({ days }) => days.length === 3 && days.every(data => data.length === points.length && data.every(Boolean)));
      fetchedAt = Math.min(fetchedAt, batch.fetchedAt);
      const data = batch.days[day] ?? [];
      points.forEach((point, i) => samples.set(pointKey(point), data[i] ?? null));
    } catch (error) {
      // A shared load rejects for every waiting day, including the last batch.
      const busy = error instanceof ProviderBusyError ? error : providerTimeout(error);
      if (busy) retryAt = await corridorDeadline(busy.retryAt);
      else logRouteError('Travel Corridors', error);
    }
  }

  const results = corridors.map(({ name, waypoints, path }) => ({
    ...summarizeCorridor(name, waypoints, waypoints.map(point => samples.get(pointKey(point)) ?? null)),
    path,
  }));
  const expires = Math.min(fetchedAt + 30 * 60_000, (hour + 1) * 3_600_000);
  return { results, fetchedAt, retryAt, remaining: Math.floor((expires - Date.now()) / 1000) };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const dayParam = request.nextUrl.searchParams.get('day') ?? '0';
    if (!/^[012]$/.test(dayParam)) {
      return NextResponse.json({ error: 'Invalid day parameter' }, { status: 400, headers: rateLimitHeaders });
    }
    const forecastDay = Number(dayParam);
    const { results, fetchedAt, retryAt, remaining } = await loadOutlook(forecastDay);
    const complete = results.every(({ coverage }) => coverage.available === coverage.total);

    const retryIn = Math.ceil((retryAt - Date.now()) / 1000);
    return NextResponse.json({
      ...(retryIn > 0 && !complete ? { retryIn } : {}),
      corridors: results,
      worstCorridors: getWorstCorridors(results, 5),
      forecastDay,
      fetchedAt: new Date(fetchedAt).toISOString(),
    }, {
      headers: {
        'Cache-Control': complete && remaining > 0 ? `public, s-maxage=${remaining}` : 'no-store',
        ...(retryIn > 0 && !complete ? { 'Retry-After': String(retryIn) } : {}),
        ...rateLimitHeaders,
      },
    });
  }, { context: 'Travel Corridors API', errorMessage: 'Failed to fetch corridor data' });
}
