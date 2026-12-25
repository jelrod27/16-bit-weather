import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { createWeatherCache } from '@/lib/cache/weather-cache'
import { fetchRadarNowcast, roundCacheCoordinate, type RadarNowcastSnapshot } from '@/lib/radar/radar-nowcast'
import { ProviderBusyError } from '@/lib/weather/open-meteo-backoff'
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

export const dynamic = 'force-dynamic'

const nowcasts = createWeatherCache<RadarNowcastSnapshot>({
  name: 'nowcast', ttlMs: 5 * 60_000, fallbackMs: 10 * 60_000, maxEntries: 256,
  // A cached "now" must still describe the current accumulation interval.
  usable: value => {
    const remaining = value.slots[0]?.timestamp - Date.now()
    return remaining > 0 && remaining <= 900_000 && Date.now() - Date.parse(value.generatedAt) < 900_000
  },
})

function parseCoordinate(value: string | null): number | null {
  if (value == null || value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    try {
      const lat = parseCoordinate(request.nextUrl.searchParams.get('lat'))
      const lon = parseCoordinate(request.nextUrl.searchParams.get('lon'))

      if (lat == null || lon == null) {
        return NextResponse.json(
          { error: 'Missing required parameters: lat, lon' },
          { status: 400, headers: rateLimitHeaders },
        )
      }

      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return NextResponse.json(
          { error: 'Coordinates out of valid range' },
          { status: 400, headers: rateLimitHeaders },
        )
      }

      const key = [lat, lon].map(roundCacheCoordinate).join(',')
      const nowcast = await nowcasts.load(key, () => fetchRadarNowcast(lat, lon, fetch))
      const slotSeconds = Math.floor((nowcast.slots[0].timestamp - Date.now()) / 1000)
      if (slotSeconds <= 0 || slotSeconds > 900) throw new Error('No current precipitation interval')
      const age = Math.ceil((Date.now() - Date.parse(nowcast.generatedAt)) / 1000)
      const remaining = Math.max(0, Math.min(slotSeconds, 300 - age))

      return NextResponse.json(nowcast, {
        headers: {
          'Cache-Control': remaining ? `public, s-maxage=${remaining}` : 'no-store',
          ...rateLimitHeaders,
        },
      })
    } catch (error) {
      if (error instanceof ProviderBusyError) {
        const seconds = Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))
        return NextResponse.json({ error: 'Precipitation nowcast temporarily unavailable' }, {
          status: 503,
          headers: { ...rateLimitHeaders, 'Cache-Control': 'no-store', 'Retry-After': String(seconds) },
        })
      }
      logRouteError('radar-nowcast', error)
      return NextResponse.json(
        { error: 'Failed to load short-range precipitation nowcast' },
        { status: 502 },
      )
    }
  }, { context: 'radar-nowcast' })
}
