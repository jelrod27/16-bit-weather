import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { FLASH_WINDOW, flashBounds, visibleFlashes } from '@/lib/radar/flashes'
import { glmReport } from '@/lib/radar/glm'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const query = request.nextUrl.searchParams
    const end = Number(query.get('end'))
    const age = Date.now() - end
    const extent = query.get('bbox')?.split(',').map(value => value.trim() ? Number(value) : NaN)
    const bounds = extent && flashBounds(extent)
    if (!bounds || !Number.isSafeInteger(end) || end % FLASH_WINDOW || age < 0 || age > 3 * 3600000) {
      throw new ApiError(400, 'Expected a recent five-minute interval and a valid US viewport.')
    }
    const report = await glmReport(end, request.signal)
    const flashes = visibleFlashes(report.flashes, end, bounds)
    return NextResponse.json({ ...report, flashes }, { headers: {
      ...rateLimitHeaders, 'Cache-Control': report.status === 'complete' ? 'private, max-age=600' : 'no-store',
    } })
  }, { rateLimitBucket: 'tiles', errorStatus: 502, errorMessage: 'Lightning observations unavailable.' })
}
