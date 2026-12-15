import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { observationCatalog } from '@/lib/radar/nowcoast'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const kind = request.nextUrl.searchParams.get('kind')
    if (kind !== 'lightning' && kind !== 'satellite') throw new ApiError(400, 'Unknown observation product.')
    const layers = await observationCatalog(kind)
    if (!layers.length) throw new ApiError(503, 'No dated observations available.')
    return NextResponse.json(layers, { headers: {
      ...rateLimitHeaders, 'Cache-Control': 'public, s-maxage=120',
    } })
  }, { errorStatus: 502, errorMessage: 'Observation catalog unavailable.' })
}
