import { parseVtecFromParameters } from '@/lib/bitwatch/vtec'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

function terminal(alert: NWSAlertDetail): boolean {
  return alert.messageType?.trim().toLowerCase() === 'cancel' || ['CAN', 'EXP', 'UPG'].includes(alert.vtecAction ?? '')
}

type SegmentIdentity = Pick<NWSAlertDetail, 'id' | 'warningEventId'> &
  Partial<Pick<NWSAlertDetail, 'ugc' | 'affectedZones' | 'vtecAction' | 'vtecRaw' | 'referenceIds' |
    'sent' | 'description' | 'sender'>>

function segmentKeys(alert: SegmentIdentity): string[] {
  const event = alert.warningEventId || alert.id
  const ugc = (alert.ugc ?? []).map((code) => code.trim().toUpperCase()).filter(Boolean)
  const areas = ugc.length ? ugc : (alert.affectedZones ?? []).map((zone) => zone.trim().toUpperCase()).filter(Boolean)
  // Legacy records without geographic identifiers can only resolve at event level.
  return areas.length ? [...new Set(areas)].map((area) => `${event}:${area}`) : [event]
}

// A midnight continuation may be stored under the opening year while the
// point feed only knows the sent year. Scope comparisons to the same raw
// VTEC series, sent year, sender and full set of geographic segments.
export function continuationScope(alert: SegmentIdentity): { key: string; aligned: boolean } | undefined {
  if (!alert.warningEventId || alert.vtecAction !== 'CON' || !alert.sender || !alert.sent || !Number.isFinite(Date.parse(alert.sent))) return
  const actions = parseVtecFromParameters({ VTEC: alert.vtecRaw }, alert.description ?? '', alert.sent)
  const action = actions[0]
  if (actions.length !== 1 || action.action !== 'CON' || !action.startRaw.startsWith('000000') ||
      action.eventId.slice(0, -4) !== alert.warningEventId.slice(0, -4)) return
  const segments = segmentKeys({ ...alert, warningEventId: action.eventId }).sort()
  // Without area identifiers only the identical CAP message can match.
  const unzoned = segments.length === 1 && segments[0] === action.eventId
  const key = JSON.stringify([alert.sender, segments, unzoned ? alert.id : null])
  return { key, aligned: action.eventId !== alert.warningEventId }
}

function continuationKeys(alert: SegmentIdentity, scope: string): string[] {
  return [alert.id, ...(alert.referenceIds ?? [])].filter(Boolean).map(id => `continuation:${scope}:${id}`)
}

/** Point confirmation may span CAP revisions, but never independent segments. */
export function pointConfirmationKeys(alert: SegmentIdentity): string[] {
  const segments = segmentKeys(alert).sort()
  const event = alert.warningEventId || alert.id
  if (segments.length === 1 && segments[0] === event) return [alert.id]
  const keys = [alert.id, `segment:${JSON.stringify(segments)}`]
  const scope = continuationScope(alert)
  if (scope) {
    if (!scope.aligned) keys.push(`unresolved-year:${scope.key}`)
    keys.push(...continuationKeys(alert, scope.key))
  }
  return keys
}

// Resolve the year before comparing revision times. Otherwise one CAP
// message can survive under both its source and canonical event keys.
export function alignPointContinuations(local: NWSAlertDetail[], national: NWSAlertDetail[]): NWSAlertDetail[] {
  if (!local.some(a => a.vtecAction === 'CON')) return local
  const origins = new Map<string, Set<string>>()
  for (const alert of national) {
    const scope = continuationScope(alert)
    if (!scope?.aligned) continue
    for (const key of continuationKeys(alert, scope.key)) {
      const ids = origins.get(key) ?? new Set<string>()
      ids.add(alert.warningEventId)
      origins.set(key, ids)
    }
  }
  if (!origins.size) return local
  return local.map(alert => {
    const scope = continuationScope(alert)
    if (!scope || scope.aligned) return alert
    const ids = new Set(continuationKeys(alert, scope.key).flatMap(key => [...(origins.get(key) ?? [])]))
    const [origin] = ids
    return ids.size === 1 ? { ...alert, warningEventId: origin } : alert
  })
}

/** A same-zone continuation without a shared CAP reference can defer an
 * end notice for an already tracked warning, but cannot start a delivery. */
export function hasUnconfirmedPointContinuation(alert: SegmentIdentity, pointKeys: Set<string>): boolean {
  const scope = continuationScope(alert)
  return !!scope?.aligned && pointKeys.has(`unresolved-year:${scope.key}`)
}

/** Resolve source revisions per geographic segment before checking validity.
 * A cancellation in one county must not remove the event in another county.
 * Unknown validity or a partially superseded polygon is unavailable, never clear. */
export function selectActiveAlerts(
  alerts: NWSAlertDetail[],
  nowMs = Date.now(),
  onPartialCoverage?: () => void,
): NWSAlertDetail[] {
  const latest = new Map<string, NWSAlertDetail>()
  for (const alert of alerts) {
    // Missing legacy timestamps are allowed; malformed source times are not.
    // Validate even terminal revisions before they can lose to an older alert.
    for (const timestamp of [alert.sent, alert.effective]) {
      if (timestamp?.trim() && !Number.isFinite(Date.parse(timestamp))) {
        throw new Error('Alert validity is unavailable')
      }
    }
    for (const key of segmentKeys(alert)) {
      const prior = latest.get(key)
      const sent = Date.parse(alert.sent) || 0
      const priorSent = prior ? Date.parse(prior.sent) || 0 : 0
      if (!prior || sent > priorSent || (sent === priorSent && terminal(alert))) latest.set(key, alert)
    }
  }
  return [...new Set(latest.values())].filter((alert) => {
    if (terminal(alert)) return false
    const endTimes = [alert.expires, alert.ends].map(Date.parse).filter(Number.isFinite)
    if (endTimes.length === 0) throw new Error('Alert validity is unavailable')
    const effective = Date.parse(alert.effective)
    if (Math.min(...endTimes) <= nowMs || (Number.isFinite(effective) && effective > nowMs)) return false
    if (segmentKeys(alert).some((key) => latest.get(key) !== alert)) {
      // The old polygon spans both retained and superseded areas. Without an
      // authoritative replacement boundary, neither that polygon nor a clear
      // location status is safe to publish. Let consumers show unavailable.
      // A local comparison may still have independent positive matches.
      // All other callers require a complete set and must fail closed.
      if (!onPartialCoverage) throw new Error('Updated alert coverage is unavailable')
      onPartialCoverage()
      return false
    }
    return true
  })
}
