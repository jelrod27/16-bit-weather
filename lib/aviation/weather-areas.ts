import type { AviationAlert } from '@/lib/services/aviation-service'
import type { Feature, Polygon } from 'geojson'

export type AdvisoryType = 'SIGMET' | 'AIRMET'
export type WeatherArea = Feature<Polygon, {
  id: string
  type: AdvisoryType
  hazard: string
  validFrom: string
  validTo: string
}>

export interface WeatherAreas {
  areas: WeatherArea[]
  complete: boolean
}

export const AREA_COLORS = { SIGMET: '#c02645', AIRMET: '#7540be' }

const ADVISORY_MAX_AGE_MS = 10 * 60_000

function validAt(alert: { validFrom: string, validTo: string }, now: number): boolean {
  if (typeof alert?.validFrom !== 'string' || typeof alert.validTo !== 'string') return false
  return Date.parse(alert.validFrom.replace(' ', 'T')) <= now && now < Date.parse(alert.validTo.replace(' ', 'T'))
}

// Apply the display cap only after filtering by validity. A cached snapshot
// may include the next issuance or advisories that have since expired.
export function tickerSample<T extends { type: string }>(alerts: T[]): T[] {
  const counts = new Map<string, number>()
  return alerts.filter(({ type }) => {
    const count = (counts.get(type) ?? 0) + 1
    counts.set(type, count)
    return count <= 10
  })
}

export function activeAreas(data: WeatherAreas, now: number): WeatherAreas {
  const areas = data.areas.filter(({ properties }) => validAt(properties, now))
  return { areas, complete: data.complete && areas.length === data.areas.length }
}

export type AdvisoryCoverage = 'Advisories unavailable' | 'Stale data hidden' | 'Incomplete coverage' | null

export function currentAdvisories(
  snapshot: AviationAlert[], weather: WeatherAreas | null, fetchedAt: number | null, now: number,
): { alerts: AviationAlert[], weather: WeatherAreas | null, coverage: AdvisoryCoverage } {
  if (!fetchedAt || !Number.isFinite(fetchedAt) || !Number.isFinite(now) || fetchedAt - now > ADVISORY_MAX_AGE_MS) {
    return { alerts: [], weather: null, coverage: 'Advisories unavailable' }
  }
  if (now - fetchedAt > ADVISORY_MAX_AGE_MS) {
    return { alerts: [], weather: null, coverage: 'Stale data hidden' }
  }
  const at = Math.max(now, fetchedAt)
  const alerts = snapshot.filter(alert => validAt(alert, at))
  const current = weather && activeAreas(weather, at)
  const complete = current?.complete && alerts.length === snapshot.length && current.areas.length === alerts.length
  return {
    alerts, weather: current,
    coverage: complete ? null : current || alerts.length ? 'Incomplete coverage' : 'Advisories unavailable',
  }
}
