import { NextResponse } from 'next/server'
import { withApiRoute, ApiError } from '@/lib/api/with-api-route'
import { fetchOpenMeteoSky } from '@/lib/open-meteo'
import { createWeatherCache } from '@/lib/cache/weather-cache'
import { isSkyFresh, readSkyEstimate, type SkyEstimate } from '@/lib/sky/estimate'
import { parseSingleCoordinateParams } from '@/lib/utils/coordinates'
import type { NextRequest } from 'next/server'

const estimates = createWeatherCache<SkyEstimate>({
  name: 'sky', ttlMs: 15 * 60_000, maxEntries: 250, usable: value => isSkyFresh(value, Date.now()),
})

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const parsed = parseSingleCoordinateParams(request.nextUrl.searchParams)
    if (!parsed) throw new ApiError(400, 'A valid latitude and longitude are required')
    const { lat, lon } = parsed
    const key = `${lat},${lon}`
    const estimate = await estimates.load(key, async () => {
      const { body, providerReceivedAt } = await fetchOpenMeteoSky(lat, lon)
      const value = readSkyEstimate(body, Date.now(), providerReceivedAt)
      if (!value) throw new ApiError(502, 'Current sky estimate unavailable')
      return value
    })
    return NextResponse.json(estimate, { headers: { ...rateLimitHeaders, 'Cache-Control': 'no-store' } })
  }, { context: 'Read your sky', rateLimitBucket: 'content', errorStatus: 502, errorMessage: 'Current sky estimate unavailable' })
}
