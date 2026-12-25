/**
 * 16-Bit Weather Platform - v1.0.0
 *
 * Precipitation History API Route
 * Fetches 24-hour precipitation totals using Open-Meteo
 * Available for all users with 15-minute cache TTL
 */

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { createWeatherCache } from '@/lib/cache/weather-cache';
import { ProviderBusyError } from '@/lib/weather/open-meteo-backoff';
import { fetchPrecipitationHistory } from '@/lib/open-meteo';
import { isExpectedUpstreamHttpError, logRouteError } from '@/lib/error-utils'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'

// 15 minutes — precipitation changes fast during active rain.
const history = createWeatherCache<{
  forecast: Awaited<ReturnType<typeof fetchPrecipitationHistory>>;
  receivedAt: number;
}>({ name: 'rain', ttlMs: 15 * 60_000, maxEntries: 250 });

interface PrecipitationResponse {
  currentRain: number;
  currentSnow: number;
  rain24h: number;
  snow24h: number;
  todayRain: number;
  yesterdayRain: number;
  todaySnow: number;
  yesterdaySnow: number;
  lastUpdated: string;
  dataSource: 'day_summary' | 'timemachine';
  dataAvailable: boolean;
  dataQuality: 'full' | 'partial';
}

// Convert mm to inches
function mmToInches(mm: number): number {
  return Math.round((mm / 25.4) * 100) / 100;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    try {
      const sp = request.nextUrl.searchParams;
      const lat = sp.get('lat');
      const lon = sp.get('lon');

      if (!lat || !lon) {
        return NextResponse.json(
          { error: 'Missing required parameters: lat, lon' },
          { status: 400 }
        );
      }

      const latitude = Number(lat);
      const longitude = Number(lon);

      if (!lat.trim() || !lon.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        return NextResponse.json(
          { error: 'Invalid coordinates' },
          { status: 400 }
        );
      }

      const cacheKey = `${latitude},${longitude}`;
      const cached = history.get(cacheKey);
      const { forecast, receivedAt } = cached ?? await history.load(cacheKey, async () => {
        const data = await fetchPrecipitationHistory(latitude, longitude);
        // Missing totals must never be presented as zero rain or snow.
        const required = [data.current?.temperature_2m, data.current?.precipitation, data.utc_offset_seconds,
          ...[0, 1].flatMap(i => [data.daily?.precipitation_sum?.[i], data.daily?.temperature_2m_max?.[i]])];
        if (data.daily?.time?.length !== 2 || !required.every(Number.isFinite)) {
          throw new ApiError(502, 'Incomplete precipitation data');
        }
        return { forecast: data, receivedAt: Date.now() };
      }, ({ forecast: data }) => data.hourly?.time?.length >= 24 &&
        data.hourly.precipitation?.length === data.hourly.time.length &&
        data.hourly.precipitation.every(Number.isFinite));

      const current = forecast.current;
      const daily = forecast.daily;
      const hourly = forecast.hourly;

      // Current precipitation rate
      const currentPrecipMm = current?.precipitation ?? 0;
      const currentTempF = current?.temperature_2m ?? 40;
      const isSnow = currentTempF <= 32;

      const currentRain = isSnow ? 0 : mmToInches(currentPrecipMm);
      const currentSnow = isSnow ? mmToInches(currentPrecipMm) : 0;

      // Daily totals from Open-Meteo daily.precipitation_sum
      // With past_days=1, forecast_days=1: index 0 = yesterday, index 1 = today
      const yesterdayPrecipMm = daily?.precipitation_sum?.[0] ?? 0;
      const todayPrecipMm = daily?.precipitation_sum?.[1] ?? 0;

      // Determine snow vs rain for daily totals using daily temperature
      // If max temp is <= 32F, classify as snow
      const yesterdayMaxF = daily?.temperature_2m_max?.[0] ?? 40;
      const todayMaxF = daily?.temperature_2m_max?.[1] ?? 40;

      const todayIsSnow = todayMaxF <= 32;
      const yesterdayIsSnow = yesterdayMaxF <= 32;

      const todayRain = todayIsSnow ? 0 : mmToInches(todayPrecipMm);
      const todaySnow = todayIsSnow ? mmToInches(todayPrecipMm) : 0;
      const yesterdayRain = yesterdayIsSnow ? 0 : mmToInches(yesterdayPrecipMm);
      const yesterdaySnow = yesterdayIsSnow ? mmToInches(yesterdayPrecipMm) : 0;

      // Calculate true rolling 24h precipitation total from hourly data
      // With past_days=1, hourly data spans yesterday midnight → today end
      //
      // TIMEZONE FIX: Open-Meteo returns local wall-clock times (no UTC offset)
      // when timezone=auto. Parse with 'Z' suffix to treat as UTC, then subtract
      // the location's utc_offset_seconds to get the true UTC epoch.
      const now = new Date();
      const utcOffsetMs = (forecast.utc_offset_seconds ?? 0) * 1000;
      let hourly24hPrecipMm = 0;
      let hourlySnow24hMm = 0;
      let hourlySamplesInWindow = 0;

      if (hourly?.time && hourly?.precipitation) {
        const nowMs = now.getTime();
        const oneDayAgo = nowMs - 24 * 60 * 60 * 1000;
        for (let i = 0; i < hourly.time.length; i++) {
          // Convert location-local timestamp to true UTC epoch
          const hourMs = new Date(hourly.time[i] + 'Z').getTime() - utcOffsetMs;
          if (hourMs >= oneDayAgo && hourMs <= nowMs) {
            const precipMm = hourly.precipitation[i];
            if (!Number.isFinite(precipMm)) continue;
            // Per-hour snow classification using hourly temperature if available
            const hourTempF = hourly.temperature_2m?.[i];
            const hourIsSnow = hourTempF != null ? hourTempF <= 32 : currentTempF <= 32;
            if (hourIsSnow) {
              hourlySnow24hMm += precipMm;
            } else {
              hourly24hPrecipMm += precipMm;
            }
            hourlySamplesInWindow++;
          }
        }
      }

      // Require near-full coverage (22+ of 24 hours) to trust hourly rolling sum.
      // With past_days=1 we get 48 hours of data, so this should almost always pass.
      const hourlyHasFullCoverage = hourlySamplesInWindow >= 22;

      let rain24h: number;
      let snow24h: number;

      if (hourlyHasFullCoverage) {
        // Primary path: true rolling 24h sum from hourly data
        rain24h = mmToInches(hourly24hPrecipMm);
        snow24h = mmToInches(hourlySnow24hMm);
      } else {
        // Fallback: sum daily totals (conservative — may slightly overcount)
        rain24h = todayRain + yesterdayRain;
        snow24h = todaySnow + yesterdaySnow;
      }


      const precipitationData: PrecipitationResponse = {
        currentRain,
        currentSnow,
        rain24h,
        snow24h,
        todayRain,
        yesterdayRain,
        todaySnow,
        yesterdaySnow,
        lastUpdated: new Date(receivedAt).toISOString(),
        dataSource: 'day_summary',
        dataAvailable: true,
        dataQuality: hourlyHasFullCoverage ? 'full' : 'partial',
      };

      const remaining = Math.max(0, 900 - Math.ceil((Date.now() - receivedAt) / 1000));
      return NextResponse.json(precipitationData, {
        headers: {
          'X-Cache': cached ? 'HIT' : 'MISS',
          'Cache-Control': hourlyHasFullCoverage ? `private, max-age=${remaining}` : 'no-store',
          ...rateLimitHeaders,
        },
      });

    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof ProviderBusyError || isExpectedUpstreamHttpError(error)) {
        throw new ApiError(502, 'Failed to fetch precipitation data');
      }
      logRouteError('Precipitation API', error);
      return NextResponse.json(
        { error: 'Failed to fetch precipitation data' },
        { status: 500 }
      );
    }
  })
}
