import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, withApiRoute } from '@/lib/api/with-api-route'
import { flightTimeZones } from '@/lib/aviation/airport-time-zones'
import { sanitizeCallsign } from '@/lib/aviation/fetch-aviation-upstream'
import { airlineSchedule, canCheckSchedule } from '@/lib/services/airline-schedule'
import { resolveAirport } from '@/lib/services/flight-lookup-service'
import { getFlightPlans } from '@/lib/services/freeflightmap'

async function timingEndpoint(code: string) {
  try {
    const airport = await resolveAirport(code)
    return { airport, zoneCode: airport?.icao ?? code }
  } catch {
    // A three-letter FAA identifier may belong to a different airport in
    // IATA. Only trust a four-letter ICAO code when NASR cannot be checked.
    return { airport: null, zoneCode: code.length === 4 ? code : null }
  }
}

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
    const [origin, destination] = await Promise.all([
      timingEndpoint(current.departure),
      timingEndpoint(current.destination),
    ])
    return NextResponse.json({
      originAirport: origin.airport,
      destinationAirport: destination.airport,
      origin: current.departure,
      destination: current.destination,
      ...flightTimeZones(origin.zoneCode, destination.zoneCode),
      canCheckSchedule: canCheckSchedule(callsign, origin.zoneCode, destination.zoneCode) || undefined,
      schedule: request.nextUrl.searchParams.get('schedule') === '1'
        ? await airlineSchedule(callsign, origin.zoneCode, destination.zoneCode, current.departed)
        : undefined,
      departed: current.departed,
      estimatedArrival: current.estimatedArrival ?? null,
      fetchedAt: plans.fetchedAt,
    }, { headers })
  }, { errorStatus: 502, errorMessage: 'Flight times unavailable' })
}
