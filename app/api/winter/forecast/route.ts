import { NextResponse } from 'next/server'
import { withApiRoute } from '@/lib/api/with-api-route'
import { parseSingleCoordinateParams } from '@/lib/utils/coordinates'
import { fetchLocalWinterForecast } from '@/lib/winter/local-forecast'
import type { NextRequest } from 'next/server'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const parsed = parseSingleCoordinateParams(request.nextUrl.searchParams)
    const headers = { ...rateLimitHeaders, 'Cache-Control': 'no-store' }
    if (!parsed) {
      return NextResponse.json({ error: 'Valid latitude and longitude are required.' }, { status: 400, headers })
    }
    const forecast = await fetchLocalWinterForecast(parsed.lat, parsed.lon)
    if (forecast.status === 'unavailable') {
      return NextResponse.json({ error: forecast.message ?? 'The official local winter forecast is unavailable.' }, { status: 502, headers })
    }
    return NextResponse.json(forecast, { status: 200, headers })
  }, { context: 'winter/forecast', errorMessage: 'The official local winter forecast is unavailable.', errorStatus: 502 })
}
