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
  fetchWeatherForWaypoints,
  WaypointRateLimitError,
  type WaypointWeather,
} from '@/lib/services/travel-corridor-service';
import { createWeatherCache } from '@/lib/cache/weather-cache';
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
const batches = createWeatherCache<Array<WaypointWeather | null>>({ name: 'corridors', ttlMs: 10 * 60_000, maxEntries: 12 });
let retryAt = 0;

async function loadOutlook(day: number) {
  const samples = new Map<string, WaypointWeather | null>();
  // Shared work has its own deadline, independent of any one browser disconnect.
  const deadline = AbortSignal.timeout(15_000);
  for (let index = 0; index < uniquePoints.length; index += BATCH_SIZE) {
    const points = uniquePoints.slice(index, index + BATCH_SIZE);
    const key = `${day}:${index}`;
    try {
      const data = await batches.load(key, async () => {
        if (Date.now() < retryAt || deadline.aborted) return [];
        return fetchWeatherForWaypoints(points, day, {
          requestSignal: deadline, userAgent: '16-Bit-Weather/travel-corridors',
        });
      }, data => data.length === points.length && data.every(Boolean));
      points.forEach((point, i) => samples.set(pointKey(point), data[i] ?? null));
    } catch (error) {
      if (error instanceof WaypointRateLimitError) retryAt = Math.max(retryAt, error.retryAt);
      else logRouteError('Travel Corridors', error);
    }
  }

  return corridors.map(({ name, waypoints, path }) => ({
    ...summarizeCorridor(name, waypoints, waypoints.map(point => samples.get(pointKey(point)) ?? null)),
    path,
  }));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const dayParam = request.nextUrl.searchParams.get('day') ?? '0';
    if (!/^[012]$/.test(dayParam)) {
      return NextResponse.json({ error: 'Invalid day parameter' }, { status: 400, headers: rateLimitHeaders });
    }
    const forecastDay = Number(dayParam);
    const results = await loadOutlook(forecastDay);
    const complete = results.every(({ coverage }) => coverage.available === coverage.total);

    return NextResponse.json({
      corridors: results,
      worstCorridors: getWorstCorridors(results, 5),
      forecastDay,
      fetchedAt: new Date().toISOString(),
    }, {
      headers: {
        // Never freeze an incomplete map in the CDN. Leave room for ten minutes
        // of batch reuse within the original thirty-minute freshness budget.
        'Cache-Control': complete ? 'public, s-maxage=1200, stale-while-revalidate=600' : 'no-store',
        ...rateLimitHeaders,
      },
    });
  }, { context: 'Travel Corridors API', errorMessage: 'Failed to fetch corridor data' });
}
