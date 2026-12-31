import { parseVtecFromParameters } from './vtec'
import { isTerminalAlert, latestAlertSegments } from '@/lib/warnings/active-alerts'
import { isCurrentAlertTime, isVerifiedEvent } from '@/lib/warnings/activity'
import { canCompareWarningRevisions, type NWSAlertDetail, type NwsAlertSnapshot } from '@/lib/services/nws-alerts-service'

// A zero VTEC start supplies no origin year. Use the last known origin
// for the series as of the revision, including events opened before the
// comparison window. A later NEW can reuse the number in its own year.
function resolveRevisionYears(rows: NWSAlertDetail[], revisions: NWSAlertDetail[]): {
  published: Map<string, NWSAlertDetail>
  changes: Map<string, NWSAlertDetail>
} {
  const origins = new Map<string, string>()
  const byMessage = new Map<string, string>()
  const messages = [...rows, ...revisions].sort((a, b) => Date.parse(a.sent) - Date.parse(b.sent))
  for (const alert of messages) {
    const id = alert.warningEventId
    if (!isVerifiedEvent(id) || !id.includes('.W.')) continue
    const series = id.slice(0, id.lastIndexOf('.'))
    const vtec = parseVtecFromParameters({ VTEC: alert.vtecRaw }, alert.description, alert.sent)
      .find(action => action.eventId === id && action.action === alert.vtecAction)
    let origin = id
    if (vtec?.startRaw.startsWith('000000') && vtec.action !== 'NEW') {
      // A late cancellation can refer to the old event after number reuse.
      const referenced = alert.referenceIds?.map(ref => byMessage.get(series + '/' + ref)).find(Boolean)
      origin = referenced ?? origins.get(series) ?? id
    }
    if (!origins.has(series) || origin === id) origins.set(series, origin)
    byMessage.set(series + '/' + alert.id, origin)
  }
  const normalize = (alert: NWSAlertDetail): NWSAlertDetail => {
    const id = alert.warningEventId
    const origin = byMessage.get(id.slice(0, id.lastIndexOf('.')) + '/' + alert.id)
    return origin && origin !== id ? { ...alert, warningEventId: origin } : alert
  }
  return { published: latestAlertSegments(rows.map(normalize)), changes: latestAlertSegments(revisions.map(normalize)) }
}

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
    const { published, changes } = resolveRevisionYears(rows, revisions)
    const missing = new Set<string>()
    const outdated = new Set<string>()
    const cancelled = new Set<string>()
    for (const [key, revision] of changes) {
      const id = revision.warningEventId
      const sent = Date.parse(revision.sent)
      // A terminal without area identifiers applies to the whole event.
      // Suppress superseded segment revisions even after a clean removal.
      const terminal = changes.get(id)
      if (terminal && isTerminalAlert(terminal) && Date.parse(terminal.sent) >= sent) {
        if (key === id && [...published.values()].some(row =>
          row.warningEventId === id && Date.parse(row.sent) <= sent)) cancelled.add(id)
        continue
      }
      const current = published.get(key)
      if (current && Date.parse(current.sent) > sent) continue
      if (isTerminalAlert(revision)) {
        const unscoped = published.get(id)
        if (current || (unscoped && Date.parse(unscoped.sent) <= sent)) cancelled.add(id)
      } else if (!(Date.parse(revision.effective) > now || Date.parse(revision.expires) <= now ||
          Date.parse(revision.ends) <= now)) {
        if (!current) missing.add(id)
        else if (current.id !== revision.id || Date.parse(current.sent) !== Date.parse(revision.sent)) outdated.add(id)
      }
    }
    result.missing = missing.size
    result.outdated = outdated.size
    result.cancelled = cancelled.size
    result.available = !!recent && isCurrentAlertTime(recent.generatedAt, now) && canCompareWarningRevisions(recent)
  } catch {
    // Malformed comparison evidence cannot interrupt the canonical ingest.
  }
  return result
}
