import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { flightTimeZones } from '@/lib/aviation/airport-time-zones'
import { sanitizeCallsign } from '@/lib/aviation/fetch-aviation-upstream'
import { resolveAirport } from '@/lib/services/flight-lookup-service'
import { getFlightPlans } from '@/lib/services/freeflightmap'

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    const callsign = sanitizeCallsign(request.nextUrl.searchParams.get('callsign') ?? '')
    if (!callsign || callsign.length < 2 || callsign.length > 8) {
      throw new ApiError(400, 'Invalid callsign')
    }
    // Share the privacy check and callsign cache with the on-demand route.
    // A current flight can have times even when the route text is unavailable.
    const plans = await getFlightPlans(callsign, { purpose: 'route' })
    const current = plans?.current
    const headers = { ...rateLimitHeaders, 'Cache-Control': 'private, no-store' }
    if (!current) return NextResponse.json(null, { headers })
    // Static callsign routes can point to an earlier leg. Include current
    // endpoints for the direct line without looking up the filed waypoints.
    const [originAirport, destinationAirport] = await Promise.all([
      resolveAirport(current.departure).catch(() => null),
      resolveAirport(current.destination).catch(() => null),
    ])
    return NextResponse.json({
      originAirport,
      destinationAirport,
      origin: current.departure,
      destination: current.destination,
      ...flightTimeZones(originAirport?.icao ?? current.departure, destinationAirport?.icao ?? current.destination),
      departed: current.departed,
      estimatedArrival: current.estimatedArrival ?? null,
      fetchedAt: plans.fetchedAt,
    }, { headers })
  }, { errorStatus: 502, errorMessage: 'Flight times unavailable' })
}
