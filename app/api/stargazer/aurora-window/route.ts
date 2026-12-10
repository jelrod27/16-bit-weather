import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { withApiRoute } from '@/lib/api/with-api-route';
import { parseSingleCoordinateParams } from '@/lib/utils/coordinates';
import { fetchKpObservations, KP_FORECAST_URL } from '@/lib/space-weather/kp';
import { kpLevel, viewlineFor } from '@/lib/space-weather/kp-scale';
import { fetchSwpcJson } from '@/lib/services/swpc-proxy';
import { parsePlanetaryKpSeries } from '@/lib/services/swpc-kp';
import { loadParsedRtswSolarWind } from '@/lib/services/swpc-solar-wind';
import {
  computeGeomagneticLatitude,
  type AuroraWindowApiPayload,
  type KpForecastBlock,
} from '@/lib/stargazer/aurora-planner';

export const revalidate = 300;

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

      const now = Date.now();
      // Quantize coordinates to 0.1° (<0.1° effect on magnetic latitude; protects GPS privacy & cache hit rate)
      const lat = Math.round(coordinates.lat * 10) / 10;
      const lon = Math.round(coordinates.lon * 10) / 10;
      const hemisphere: 'north' | 'south' = lat >= 0 ? 'north' : 'south';
      const geomagneticLatDeg = computeGeomagneticLatitude(lat, lon);

      const [kpObsResult, kpForecastResult, solarWindResult] = await Promise.allSettled([
        fetchKpObservations(),
        fetchSwpcJson(KP_FORECAST_URL, { next: { revalidate: 900 } }),
        loadParsedRtswSolarWind(),
      ]);

      const currentSample =
        kpObsResult.status === 'fulfilled' ? kpObsResult.value.current : null;

      // Extract active & upcoming 3-hour forecast blocks (strict `>` matches swpc-kp.ts boundary)
      const forecastBlocks: KpForecastBlock[] = [];
      if (kpForecastResult.status === 'fulfilled') {
        const parsed = parsePlanetaryKpSeries(kpForecastResult.value);
        const startCutoff = now - 3 * 3600_000;
        const endCutoff = now + 48 * 3600_000;
        for (const sample of parsed.samples) {
          const timeMs = Date.parse(sample.timeTag);
          if (Number.isFinite(timeMs) && timeMs > startCutoff && timeMs <= endCutoff) {
            forecastBlocks.push({ timeTag: sample.timeTag, timeMs, kp: sample.kp });
          }
        }
      }

      const next24hBlocks = forecastBlocks.filter((b) => b.timeMs <= now + 24 * 3600_000);
      const forecastPeak24h =
        next24hBlocks.length > 0
          ? Math.max(...next24hBlocks.map((b) => b.kp))
          : null;

      const headlineKp = currentSample?.kp ?? forecastPeak24h;
      const viewline = viewlineFor(headlineKp, hemisphere);
      const stormLabel = headlineKp !== null ? kpLevel(headlineKp).storm : null;

      const sw =
        solarWindResult.status === 'fulfilled' && solarWindResult.value.available
          ? solarWindResult.value.current
          : null;

      // Never fabricate southward IMF coupling when RTSW magnetometer Bz is missing (`null`)
      const southwardBoost =
        sw !== null &&
        sw.bz !== null &&
        (sw.bz <= -5 || (sw.speed >= 520 && sw.bz < 0));

      const hasKp = currentSample !== null || forecastBlocks.length > 0;
      const availability: AuroraWindowApiPayload['availability'] = !hasKp
        ? 'unavailable'
        : sw !== null && currentSample !== null && forecastBlocks.length > 0
          ? 'ready'
          : 'partial';

      const payload: AuroraWindowApiPayload = {
        generatedAt: new Date(now).toISOString(),
        lat,
        lon,
        hemisphere,
        geomagneticLatDeg,
        kp: {
          current: currentSample?.kp ?? null,
          currentTimeTag: currentSample?.timeTag ?? null,
          isEstimate: Boolean(currentSample?.isEstimate),
          stormLabel,
          forecastPeak24h,
          forecastBlocks,
        },
        viewline,
        solarWind: {
          available: sw !== null,
          speedKmS: sw ? Math.round(sw.speed) : null,
          bzNt: sw?.bz !== null && sw?.bz !== undefined ? Math.round(sw.bz * 10) / 10 : null,
          densityPcm3:
            sw?.density !== null && sw?.density !== undefined
              ? Math.round(sw.density * 10) / 10
              : null,
          timeTag: sw?.timeTag ?? null,
          southwardBoost,
        },
        availability,
        source: 'NOAA SWPC planetary K-index, 3-day Kp forecast, and RTSW solar wind; magnetic-latitude horizon estimate (not OVATION local certainty)',
      };

      // Never cache transient upstream outages at the CDN edge
      if (availability === 'unavailable') {
        return NextResponse.json(payload, {
          status: 200,
          headers: { 'Cache-Control': 'no-store', ...rateLimitHeaders },
        });
      }

      const cacheControl =
        availability === 'partial'
          ? 'public, s-maxage=60, stale-while-revalidate=120'
          : 'public, s-maxage=300, stale-while-revalidate=600';

      return NextResponse.json(payload, {
        status: 200,
        headers: { 'Cache-Control': cacheControl },
      });
    },
    { rateLimitBucket: 'content', context: 'Stargazer Aurora Window' },
  );
}
