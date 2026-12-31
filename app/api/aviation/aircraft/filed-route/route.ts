import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { sanitizeCallsign } from '@/lib/aviation/fetch-aviation-upstream'
import { lookupFiledRoute } from '@/lib/services/filed-route'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const params = request.nextUrl.searchParams
    const callsign = sanitizeCallsign(params.get('callsign') ?? '')
    const registration = params.get('registration')?.trim().toUpperCase() ?? ''
    if (!callsign || callsign.length < 2 || callsign.length > 8 || !/^[A-Z0-9-]{0,12}$/.test(registration)) {
      throw new ApiError(400, 'Invalid callsign or registration')
    }
    const route = await lookupFiledRoute(callsign, registration)
    return NextResponse.json(route, {
      headers: { ...rateLimitHeaders, 'Cache-Control': 'private, no-store' },
    })
  }, { errorStatus: 502, errorMessage: 'Filed route unavailable' })
}
