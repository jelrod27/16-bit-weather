import { NextResponse } from 'next/server'
import { withApiRoute, ApiError } from '@/lib/api/with-api-route'
import { fetchOpenMeteoSky } from '@/lib/open-meteo'
import { readSkyEstimate } from '@/lib/sky/estimate'
import { parseSingleCoordinateParams } from '@/lib/utils/coordinates'
import type { NextRequest } from 'next/server'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const parsed = parseSingleCoordinateParams(request.nextUrl.searchParams)
    if (!parsed) throw new ApiError(400, 'A valid latitude and longitude are required')
    const { lat, lon } = parsed
    const { body, providerReceivedAt } = await fetchOpenMeteoSky(lat, lon)
    const estimate = readSkyEstimate(body, Date.now(), providerReceivedAt)
    if (!estimate) throw new ApiError(502, 'Current sky estimate unavailable')
    return NextResponse.json(estimate, { headers: { ...rateLimitHeaders, 'Cache-Control': 'no-store' } })
  }, { context: 'Read your sky', rateLimitBucket: 'content', errorStatus: 502, errorMessage: 'Current sky estimate unavailable' })
}
