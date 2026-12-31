import { ApiError } from '@/lib/api/with-api-route'
import { resolveNasrRoute, type RouteGeometry } from '@/lib/aviation/nasr'
import { getFlightPlans } from './freeflightmap'

export interface FiledRoute extends RouteGeometry {
  origin: string
  destination: string
  text: string
  fetchedAt: string
}

export async function lookupFiledRoute(callsign: string, registration: string): Promise<FiledRoute> {
  const plans = await getFlightPlans(callsign, { registration })
  if (!plans?.current?.route) throw new ApiError(404, 'No matching public flight plan')
  const { departure, destination, route } = plans.current
  return {
    origin: departure, destination, text: route, fetchedAt: plans.fetchedAt,
    ...await resolveNasrRoute(departure, destination, route),
  }
}
