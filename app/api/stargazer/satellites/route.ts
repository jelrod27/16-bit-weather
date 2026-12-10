import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { withApiRoute } from '@/lib/api/with-api-route';
import { parseSingleCoordinateParams } from '@/lib/utils/coordinates';
import { fetchSatelliteFleetSnapshot } from '@/lib/stargazer/satellite-fleet';

export const revalidate = 1800;

export async function GET(request: NextRequest): Promise<Response> {
  return withApiRoute(
    request,
    async ({ rateLimitHeaders }) => {
      const params = request.nextUrl.searchParams;
      const coordinates = parseSingleCoordinateParams(params);
      if (!coordinates) {
        return NextResponse.json(
          { error: 'Valid single lat and lon query parameters are required' },
          { status: 400, headers: rateLimitHeaders },
        );
      }

      const rawDaysParam = params.get('days');
      const rawDays = rawDaysParam && rawDaysParam.trim() !== '' ? Number(rawDaysParam) : 2;
      const days = Number.isFinite(rawDays) ? Math.min(3, Math.max(1, Math.round(rawDays))) : 2;

      // Quantize coordinates to 0.1° (~11 km, negligible for LEO passes) to improve cache locality
      const lat = Math.round(coordinates.lat * 10) / 10;
      const lon = Math.round(coordinates.lon * 10) / 10;

      const snapshot = await fetchSatelliteFleetSnapshot(lat, lon, new Date(), days);
      if (snapshot.availability.status === 'unavailable') {
        return NextResponse.json(
          { error: 'Satellite orbital data unavailable from CelesTrak' },
          { status: 502, headers: { 'Cache-Control': 'no-store', ...rateLimitHeaders } },
        );
      }

      // Public CDN cacheable response — omit per-caller rateLimitHeaders to avoid cross-user quota leakage
      const cacheControl =
        snapshot.availability.status === 'partial'
          ? 'public, s-maxage=120, stale-while-revalidate=300'
          : 'public, s-maxage=900, stale-while-revalidate=1800';

      return NextResponse.json(snapshot, {
        status: 200,
        headers: { 'Cache-Control': cacheControl },
      });
    },
    { rateLimitBucket: 'content', context: 'Stargazer Satellites' },
  );
}
