import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { createWeatherCache } from '@/lib/cache/weather-cache';
import { ProviderBusyError } from '@/lib/weather/open-meteo-backoff';
import { getForecastMoonInfo } from '@/lib/weather/forecast-moon';
import { fetchOpenMeteoForecast } from '@/lib/open-meteo';
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

// Coalesce concurrent misses and reuse fresh results on warm instances.
// Keep quota checks and client-specific headers outside the shared value.
const forecasts = createWeatherCache<{
  data: Awaited<ReturnType<typeof fetchOpenMeteoForecast>>;
  fetchedAt: number;
}>({ name: 'forecast', ttlMs: 15 * 60_000, maxEntries: 100 });

// GET /api/open-meteo/forecast?lat=..&lon=..&days=7
export async function GET(request: NextRequest) {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    try {
      const sp = request.nextUrl.searchParams;
      const lat = sp.get('lat');
      const lon = sp.get('lon');
      const days = sp.get('days');

      if (!lat || !lon) {
        return NextResponse.json(
          { error: 'Missing required parameters: lat, lon' },
          { status: 400 }
        );
      }

      const latitude = parseFloat(lat);
      const longitude = parseFloat(lon);
      if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
        return NextResponse.json(
          { error: 'Invalid coordinates provided' },
          { status: 400 }
        );
      }
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return NextResponse.json(
          { error: 'Coordinates out of valid range' },
          { status: 400 }
        );
      }

      // Allowlist unit values — they're forwarded into the upstream Open-Meteo URL.
      const tempUnitParam = sp.get('temperature_unit');
      const windUnitParam = sp.get('wind_speed_unit');
      const precipUnitParam = sp.get('precipitation_unit');
      const temperatureUnit: 'celsius' | 'fahrenheit' =
        tempUnitParam === 'celsius' ? 'celsius' : 'fahrenheit';
      const windSpeedUnit: 'mph' | 'kmh' | 'ms' | 'kn' =
        windUnitParam === 'kmh' || windUnitParam === 'ms' || windUnitParam === 'kn'
          ? windUnitParam
          : 'mph';
      const precipitationUnit: 'inch' | 'mm' = precipUnitParam === 'mm' ? 'mm' : 'inch';

      const parsedDays = days ? parseInt(days, 10) : 7;
      const forecastDays = Number.isNaN(parsedDays) ? 7 : Math.min(Math.max(parsedDays, 1), 16);
      const options = {
        countryCode: sp.get('country_code')?.toUpperCase() === 'US' ? 'US' : undefined,
        forecastDays,
        temperatureUnit,
        windSpeedUnit,
        precipitationUnit,
        ...(sp.get('timezone') === 'UTC' ? { timeZone: 'UTC' as const } : {}),
      } as const;
      const key = JSON.stringify([latitude, longitude, options]);
      const { data, fetchedAt } = await forecasts.load(key, async () => {
        const data = await fetchOpenMeteoForecast(latitude, longitude, {
          ...options, signal: AbortSignal.timeout(8500),
        });
        if (!Number.isFinite(data.current?.temperature_2m) || !data.hourly?.time?.length || !data.daily?.time?.length) {
          throw new Error('Incomplete provider forecast');
        }
        return { data, fetchedAt: Date.now() };
      });
      // Do not reset the existing 15-minute freshness budget on a hit.
      const remaining = Math.max(0, 900 - Math.ceil((Date.now() - fetchedAt) / 1000));

      let moonPhase = null;
      try { moonPhase = getForecastMoonInfo(latitude, longitude, data.timezone); }
      catch { console.warn('[forecast] Optional Moon calculation unavailable'); }
      return NextResponse.json({ ...data, moonPhase }, {
        headers: {
          'Cache-Control': `public, max-age=${remaining}, s-maxage=${remaining}`,
          ...rateLimitHeaders,
        },
      });
    } catch (error) {
      const status = error instanceof Error ? /^Open-Meteo Forecast API error (429|5\d\d)\b/.exec(error.message)?.[1] : undefined;
      if (status) console.warn('[forecast] Provider HTTP status', Number(status));
      else if (!(error instanceof ProviderBusyError)) logRouteError('Open-Meteo Forecast API', error);
      if (error instanceof ProviderBusyError || status === '429') {
        const seconds = error instanceof ProviderBusyError
          ? Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000)) : 60;
        return NextResponse.json(
          { error: 'Weather service busy' },
          { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(seconds) } }
        );
      }
      return NextResponse.json(
        { error: 'Weather service unavailable' },
        { status: 502 }
      );
    }
  })
}
