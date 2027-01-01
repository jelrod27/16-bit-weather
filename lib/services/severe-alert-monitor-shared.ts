import type { SupabaseClient } from '@supabase/supabase-js'
import {
  SCOUT_INSTRUCTION,
  WARNING_ENDED_INSTRUCTION,
  type DeliveryPhase,
} from '@/lib/bitwatch/delivery-policy'
import { loadCanonicalAlertBySlug } from '@/lib/bitwatch/ingest'
import { hasUnconfirmedPointContinuation } from '@/lib/warnings/active-alerts'
import { eventKey, matchProtectedPlace } from '@/lib/bitwatch/match'
import { claimDelivery, markDeliveryAccepted } from '@/lib/bitwatch/outbox'
import { getHubAlertsHref } from '@/lib/home/hub-links'
import type { Database, Json } from '@/lib/supabase/types'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import { classifySevereAlertTier } from '@/lib/services/severe-alert-classifier'
import type {
  MonitorNewAlert,
  MonitorNewGuestAlert,
  SevereWeatherAlertPayload,
} from '@/lib/services/severe-alert-types'

export function pointKey(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`
}

function inboxAlertId(key: string, phase: DeliveryPhase): string {
  return phase === 'new' ? key : `${key}#${phase}`
}

export function buildWarningPayload(
  locationName: string,
  savedLocationId: string,
  alert: NWSAlertDetail,
  phase: DeliveryPhase,
  manageHref?: string,
  scout?: { minutesAhead: number; nowcastWet: boolean },
): SevereWeatherAlertPayload {
  const key = eventKey(alert)
  const end = Date.parse(alert.ends)
  const expiry = Date.parse(alert.expires)
  const expires = phase !== 'ended' && Number.isFinite(end) && (!Number.isFinite(expiry) || end < expiry)
    ? alert.ends
    : alert.expires
  if (phase === 'scout' && scout) {
    const rain = scout.nowcastWet
      ? ' Nowcast rain is also increasing at the pin.'
      : ''
    return {
      alertId: inboxAlertId(key, 'scout'),
      event: 'Bitwatch Scout',
      headline: `Unofficial: a ${alert.event} cell may approach ${locationName} in about ${scout.minutesAhead} minutes.${rain}`,
      instruction: SCOUT_INSTRUCTION,
      severity: alert.severity,
      urgency: alert.urgency,
      expires,
      areaDesc: alert.areaDesc,
      locationName,
      savedLocationId,
      warningsHref: getHubAlertsHref(alert.id),
      tier: 'high',
      warningEventId: key,
      phase: 'scout',
      manageHref,
    }
  }
  const tier = phase === 'ended' ? 'high' : classifySevereAlertTier(alert)
  return {
    alertId: inboxAlertId(key, phase),
    event: alert.event,
    headline:
      phase === 'ended'
        ? `A National Weather Service ${alert.event} ended or no longer covers ${locationName}.`
        : alert.headline,
    instruction: phase === 'ended' ? WARNING_ENDED_INSTRUCTION : alert.instruction,
    severity: alert.severity,
    urgency: alert.urgency,
    expires,
    areaDesc: alert.areaDesc,
    locationName,
    savedLocationId,
    warningsHref: getHubAlertsHref(alert.id),
    tier,
    warningEventId: key,
    phase,
    manageHref,
  }
}

function endedStub(eventId: string): NWSAlertDetail {
  return {
    id: eventId,
    event: 'Warning ended',
    headline: 'A National Weather Service warning ended or no longer covers this pin.',
    severity: 'Severe',
    urgency: 'Immediate',
    expires: new Date().toISOString(),
    areaDesc: '',
    sent: new Date().toISOString(),
    effective: new Date().toISOString(),
    ends: new Date().toISOString(),
    description: '',
    instruction: WARNING_ENDED_INSTRUCTION,
    certainty: 'Unknown',
    response: 'None',
    sender: 'NWS',
    geometry: null,
    hazard: { maxHail: null, maxWind: null, source: null, damageThreat: null },
    messageType: 'Cancel',
    warningEventId: eventId,
    vtecAction: 'CAN',
    vtecRaw: [],
    ugc: [],
    affectedZones: [],
    motion: null,
  }
}

type PhaseDelivery =
  | { channel: 'in_app' }
  | {
      channel: 'email' | 'push'
      send: () => Promise<{ sent: boolean | number; skipped?: boolean; failed?: number; retired?: number }>
    }

export async function deliverPhaseChannel(
  supabase: SupabaseClient<Database>,
  item: MonitorNewAlert | MonitorNewGuestAlert,
  delivery: PhaseDelivery,
): Promise<'sent' | 'partial' | 'skipped' | 'failed' | 'duplicate'> {
  const { alert, payload } = item
  const account = 'subscription' in item
  let id: string | null | undefined
  try {
    id = await claimDelivery(supabase, {
      warningEventId: eventKey(alert),
      lifecyclePhase: payload.phase ?? 'new',
      channel: delivery.channel,
      subscriberKind: account ? 'account' : 'guest',
      subscriberId: account ? item.subscription.user_id : item.subscriber.id,
      protectedPlaceKey: account
        ? item.subscription.saved_location_id
        : pointKey(item.subscriber.latitude, item.subscriber.longitude),
      payload: { ...payload, matchMethod: alert.geometry ? 'polygon' : 'point-active' } as Json,
    })
    if (id === null) return 'duplicate'
  } catch (error) {
    // The unique inbox or guest delivery insert already guards this fallback.
    console.error('[bitwatch-outbox] claim failed', error)
  }

  let partial = false
  if (delivery.channel !== 'in_app') {
    try {
      const result = await delivery.send()
      if (result.skipped || (result.retired && !result.sent && !result.failed)) return 'skipped'
      if (!result.sent) return 'failed'
      // A recipient can have several devices. One accepted request confirms the
      // channel, while the cron still reports any failed devices separately.
      partial = Boolean(result.failed)
    } catch {
      return 'failed'
    }
  }

  // Account inbox insertion is complete before this call. Guest rows only dedupe.
  if (id) await markDeliveryAccepted(supabase, id)
  return partial ? 'partial' : 'sent'
}

export async function resolveEndedAlert(
  supabase: SupabaseClient<Database>,
  eventId: string,
  nationalAlerts: NWSAlertDetail[],
): Promise<NWSAlertDetail> {
  const fromNational = nationalAlerts.find((alert) => eventKey(alert) === eventId || alert.id === eventId)
  if (fromNational) return fromNational
  try {
    const stored = await loadCanonicalAlertBySlug(supabase, eventId)
    if (stored) return stored
  } catch (error) {
    console.error('[bitwatch-monitor] ended lookup failed', error)
  }
  return endedStub(eventId)
}

export function alreadyTracked(previousSet: Set<string>, alert: NWSAlertDetail): boolean {
  return previousSet.has(eventKey(alert)) || previousSet.has(alert.id)
}

export function coveringKeys(alerts: NWSAlertDetail[]): Set<string> {
  const keys = new Set<string>()
  for (const alert of alerts) {
    keys.add(eventKey(alert))
    keys.add(alert.id)
  }
  return keys
}

export function stillCoveredByCurrent(
  lat: number,
  lon: number,
  resolved: NWSAlertDetail,
  currentAlerts: NWSAlertDetail[],
  pointActiveKeys: Set<string> | undefined,
): boolean {
  return (
    matchProtectedPlace(lat, lon, resolved, pointActiveKeys).covered &&
    currentAlerts.some((alert) => eventKey(alert) === eventKey(resolved))
  )
}

export function rememberEndedKeys(endedSeen: Set<string>, resolved: NWSAlertDetail, prevId: string): boolean {
  const endedKey = eventKey(resolved)
  if (endedSeen.has(endedKey) || endedSeen.has(resolved.id) || endedSeen.has(prevId)) {
    return true
  }
  endedSeen.add(endedKey)
  endedSeen.add(resolved.id)
  endedSeen.add(prevId)
  return false
}

function isEventId(id: string): boolean {
  return id.startsWith('provisional:') || /^[A-Z]{4}\.[A-Z]{2}\.[A-Z]\.\d{4}\.\d{4}$/.test(id)
}

export function trackedWarnings(
  matches: NWSAlertDetail[],
  nationalAlerts: NWSAlertDetail[],
  previous: Set<string>,
  pointActiveKeys: Set<string> | undefined,
): { currentIds: string[]; liveKeys: Set<string>; endedCandidates: string[] } {
  // CAP ids change on continuation. Recognize them in old state, but persist
  // only the event key so a superseded message cannot trigger an end notice.
  const liveKeys = coveringKeys(matches)
  const tracked = new Set(matches.map(eventKey))
  for (const alert of nationalAlerts) {
    if (alert.geometry || !alreadyTracked(previous, alert)) continue
    if (pointActiveKeys === undefined || hasUnconfirmedPointContinuation(alert, pointActiveKeys)) {
      tracked.add(eventKey(alert))
      liveKeys.add(eventKey(alert))
      liveKeys.add(alert.id)
    }
  }
  // Older rows stored both event and CAP ids. A superseded CAP id is absent
  // from the current feed, but its event id still governs the end decision.
  const ids = [...previous]
  const paired = ids.some(isEventId)
  const endedCandidates = ids.filter(id =>
    !liveKeys.has(id) && (!paired || isEventId(id) || nationalAlerts.some(alert => alert.id === id)),
  )
  return { currentIds: [...tracked], liveKeys, endedCandidates }
}
