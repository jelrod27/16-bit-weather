import { ApiError } from '@/lib/api/with-api-route'
import { resolveNasrRoute, type RouteGeometry } from '@/lib/aviation/nasr'
import { getFlightPlans } from './freeflightmap'

export interface FiledRoute extends RouteGeometry {
  origin: string
  destination: string
  text: string
  fetchedAt: string
}

export async function lookupFiledRoute(callsign: string): Promise<FiledRoute> {
  const plans = await getFlightPlans(callsign, { purpose: 'route' })
  if (!plans?.current?.route) throw new ApiError(404, 'No matching public flight plan')
  const { departure, destination, route } = plans.current
  return buildFiledRoute(departure, destination, route, plans.fetchedAt)
}

export async function buildFiledRoute(
  origin: string, destination: string, text: string, fetchedAt: string,
): Promise<FiledRoute> {
  return {
    origin, destination, text, fetchedAt,
    ...await resolveNasrRoute(origin, destination, text),
  }
}
