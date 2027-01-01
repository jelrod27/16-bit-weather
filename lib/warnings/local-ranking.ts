import { extractAreaStates } from '@/lib/bitwatch/coverage'
import { alignPointContinuations, pointConfirmationKeys, selectActiveAlerts } from './active-alerts'
import { matchProtectedPlace } from '@/lib/bitwatch/match'
import { distanceKmToNwsGeometry, pointInNwsGeometry } from '@/lib/services/nws-alert-geometry'
import { compareWarningImportance } from './priority'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

/** Storm cells near a city centroid, not covering it. About 50 miles. */
export const NEARBY_WARNING_KM = 80

export function compareWarningPriority(a: NWSAlertDetail, b: NWSAlertDetail): number {
  const importance = compareWarningImportance(a, b)
  if (importance !== 0) return importance
  return new Date(a.expires).getTime() - new Date(b.expires).getTime()
}

export function isLocalWarning(
  alert: Pick<NWSAlertDetail, 'geometry'>,
  pin: { lat: number; lon: number } | null | undefined,
): boolean {
  if (!pin) return false
  return pointInNwsGeometry(pin.lat, pin.lon, alert.geometry)
}

export function isNearbyWarning(
  alert: Pick<NWSAlertDetail, 'geometry'>,
  pin: { lat: number; lon: number } | null | undefined,
  nearbyKm: number = NEARBY_WARNING_KM,
): boolean {
  if (!pin || isLocalWarning(alert, pin)) return false
  const km = distanceKmToNwsGeometry(pin.lat, pin.lon, alert.geometry)
  return km != null && km <= nearbyKm
}

// Keep a retained national polygon available for browsing without treating
// it as a current local observation. A conflicting empty check is uncertain.
export function mergePointWarnings(
  local: NWSAlertDetail[], national: NWSAlertDetail[],
  pin: { lat: number; lon: number } | null, retained: boolean,
) {
  const aligned = retained ? local : alignPointContinuations(local, national)
  const keys = new Set(aligned.flatMap(pointConfirmationKeys))
  // During a cross-feed revision, discard only the ambiguous older segment.
  // Keep independent current hazards and never infer an empty pin from a partial set.
  let partial = false
  const current = retained || !national.length || !local.length
    ? selectActiveAlerts(retained ? local : [...aligned, ...national])
    : selectActiveAlerts([...aligned, ...national], Date.now(), () => { partial = true })
  if (partial && (!pin || !current.some(a => matchProtectedPlace(pin.lat, pin.lon, a, keys).covered))) {
    throw new Error('Updated local coverage is unavailable')
  }
  const previous = retained ? national.filter(a => !pointConfirmationKeys(a).some(key => keys.has(key))) : []
  if (!current.length && previous.some(a => isLocalWarning(a, pin))) {
    throw new Error('Local and retained warnings conflict')
  }
  // A revision can expand an event to new zones. Do not convert the loss
  // of a previously confirmed segment into a report of zero matches.
  const currentKeys = new Set(current.flatMap(pointConfirmationKeys))
  if (pin && aligned.some(a => !pointConfirmationKeys(a).some(key => currentKeys.has(key))) &&
      !current.some(a => matchProtectedPlace(pin.lat, pin.lon, a, keys).covered)) {
    throw new Error('Local warning coverage changed')
  }
  return { records: [...current, ...previous], current, previous, keys }
}

export function splitLocalWarnings(
  alerts: NWSAlertDetail[],
  pin: { lat: number; lon: number } | null | undefined,
  pointActiveKeys?: Set<string>,
): { onYou: NWSAlertDetail[]; nearby: NWSAlertDetail[]; elsewhere: NWSAlertDetail[] } {
  const onYou: NWSAlertDetail[] = []
  const nearby: NWSAlertDetail[] = []
  const elsewhere: NWSAlertDetail[] = []
  const nearbyDistance = new Map<string, number>()

  for (const alert of alerts) {
    if (pin && matchProtectedPlace(pin.lat, pin.lon, alert, pointActiveKeys).covered) {
      onYou.push(alert)
      continue
    }
    if (pin) {
      const km = distanceKmToNwsGeometry(pin.lat, pin.lon, alert.geometry)
      if (km != null && km <= NEARBY_WARNING_KM) {
        nearby.push(alert)
        nearbyDistance.set(alert.id, km)
        continue
      }
    }
    elsewhere.push(alert)
  }

  onYou.sort(compareWarningPriority)
  nearby.sort((a, b) => {
    const rank = compareWarningPriority(a, b)
    if (rank !== 0) return rank
    return (nearbyDistance.get(a.id) ?? Infinity) - (nearbyDistance.get(b.id) ?? Infinity)
  })
  elsewhere.sort(compareWarningPriority)
  return { onYou, nearby, elsewhere }
}

export function filterAlertsByQuery(alerts: NWSAlertDetail[], query: string): NWSAlertDetail[] {
  const q = query.trim().toLowerCase()
  if (!q) return alerts
  return alerts.filter(
    (a) =>
      a.event.toLowerCase().includes(q) ||
      a.areaDesc.toLowerCase().includes(q) ||
      a.headline.toLowerCase().includes(q) ||
      a.warningEventId?.toLowerCase().includes(q) ||
      a.ugc?.some((code) => code.toLowerCase().includes(q)),
  )
}

export type DeskEventFilter = 'all' | 'Tornado Warning' | 'Severe Thunderstorm Warning' | 'Flash Flood Warning' | 'other'

export function filterDeskAlerts(
  alerts: NWSAlertDetail[],
  input: { query: string; event: DeskEventFilter; state: string },
): NWSAlertDetail[] {
  const harm = new Set(['Tornado Warning', 'Severe Thunderstorm Warning', 'Flash Flood Warning'])
  return filterAlertsByQuery(alerts, input.query).filter((alert) => {
    if (input.event === 'other') {
      if (harm.has(alert.event)) return false
    } else if (input.event !== 'all' && alert.event !== input.event) {
      return false
    }
    if (input.state && !extractStatesFromAlert(alert).includes(input.state)) return false
    return true
  })
}

function extractStatesFromAlert(alert: NWSAlertDetail): string[] {
  const fromUgc = (alert.ugc ?? [])
    .map((code) => code.slice(0, 2).toUpperCase())
    .filter((code) => /^[A-Z]{2}$/.test(code))
  return [...new Set([...extractAreaStates(alert.areaDesc), ...fromUgc])]
}

export function uniqueAlertStates(alerts: NWSAlertDetail[]): string[] {
  return [...new Set(alerts.flatMap(extractStatesFromAlert))].sort()
}
