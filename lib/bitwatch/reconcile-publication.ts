import { parseVtecFromParameters } from './vtec'
import { isTerminalAlert, latestAlertSegments } from '@/lib/warnings/active-alerts'
import { isCurrentAlertTime, isVerifiedEvent } from '@/lib/warnings/activity'
import type { NWSAlertDetail, NwsAlertSnapshot } from '@/lib/services/nws-alerts-service'

/** Only a cross-check. Never apply these revisions to delivery or infer that
 * events outside the recent message window have ended. */
export function reconcilePublication(
  rows: NWSAlertDetail[], recent: NwsAlertSnapshot | null, harm: NWSAlertDetail[], now: number,
): { available: boolean; missing: number; outdated: number; cancelled: number } {
  const result = { available: false, missing: 0, outdated: 0, cancelled: 0 }
  try {
    const independent = harm.flatMap(alert =>
      parseVtecFromParameters({ VTEC: alert.vtecRaw }, alert.description, alert.sent)
        .map(vtec => ({ ...alert, warningEventId: vtec.eventId, vtecAction: vtec.action })))
    const revisions = [...(recent?.alerts ?? []), ...independent].filter(a =>
      isVerifiedEvent(a.warningEventId) && a.warningEventId.includes('.W.') && Date.parse(a.sent) <= now)
    const published = latestAlertSegments(rows)
    const missing = new Set<string>()
    const outdated = new Set<string>()
    const cancelled = new Set<string>()
    for (const [key, revision] of latestAlertSegments(revisions)) {
      const current = published.get(key)
      if (current && Date.parse(current.sent) > Date.parse(revision.sent)) continue
      const id = revision.warningEventId
      if (isTerminalAlert(revision)) {
        if (current) cancelled.add(id)
      } else if (!(Date.parse(revision.effective) > now || Date.parse(revision.expires) <= now ||
          Date.parse(revision.ends) <= now)) {
        if (!current) missing.add(id)
        else if (current.id !== revision.id || Date.parse(current.sent) !== Date.parse(revision.sent)) outdated.add(id)
      }
    }
    result.missing = missing.size
    result.outdated = outdated.size
    result.cancelled = cancelled.size
    result.available = !!recent && recent.pages > 0 && isCurrentAlertTime(recent.generatedAt, now) &&
      !recent.truncated && !recent.rejected && !recent.issues.length
  } catch {
    // Malformed comparison evidence cannot interrupt the canonical ingest.
  }
  return result
}
