import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { fetchRadarNowcast } from '@/lib/radar/radar-nowcast'
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

export const dynamic = 'force-dynamic'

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

      const nowcast = await fetchRadarNowcast(lat, lon)

      return NextResponse.json(nowcast, {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
          ...rateLimitHeaders,
        },
      })
    } catch (error) {
      logRouteError('radar-nowcast', error)
      return NextResponse.json(
        { error: 'Failed to load short-range precipitation nowcast' },
        { status: 502 },
      )
    }
  }, { context: 'radar-nowcast' })
}
