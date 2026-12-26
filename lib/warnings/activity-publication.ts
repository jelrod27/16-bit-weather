import { createHash } from 'node:crypto'
import { ACTIVITY_VERSION, aggregateActivity } from './activity'
import type { ActivitySnapshot } from './activity'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

function fingerprint(values: string[]): string {
  return createHash('sha256').update(JSON.stringify(values.sort())).digest('hex').slice(0, 24)
}

export function snapshotId(rows: NWSAlertDetail[], publishedAt: string): string {
  return new Date(publishedAt).toISOString() + '/' + fingerprint(rows.map(a => a.warningEventId + '/' + a.id))
}

export function publishActivity(rows: NWSAlertDetail[], publishedAt: string, sourceAt: string | null) {
  const { warnings, byFamily, ...summary } = aggregateActivity(rows)
  const members = Object.fromEntries(warnings.map(([id, segments]) => [id, fingerprint(segments.map(a =>
    JSON.stringify([a.event, a.severity, a.urgency, a.ends, a.onset, a.instruction, a.geometry, [...(a.ugc ?? [])].sort()])))]))
  return { ...summary, version: ACTIVITY_VERSION, sourceAt, publishedAt,
    id: snapshotId(rows, publishedAt), segments: rows.length, members, byFamily,
    complete: Number.isFinite(Date.parse(sourceAt ?? '')) && new Set(rows.map(a => a.id)).size === rows.length }
}

export function matchingActivity(
  raw: unknown, observedAt: string, rows: NWSAlertDetail[], current = rows,
): ActivitySnapshot | undefined {
  const a = raw as ActivitySnapshot | null
  if (!a || a.version !== ACTIVITY_VERSION || a.id !== snapshotId(rows, new Date(observedAt).toISOString())) return
  // Only a verified match against every persisted segment may be projected.
  // Expiry changes the set behind driver links, but never refreshes provenance.
  const { id, version, sourceAt, publishedAt, complete, segments, unresolved, missingZones, counts, drivers, marine } = a
  if (current.length !== rows.length) {
    const summary = aggregateActivity(current)
    return {
      id: snapshotId(current, observedAt), version, sourceAt, publishedAt, complete, segments: current.length,
      unresolved: summary.unresolved, missingZones: summary.missingZones, counts: summary.counts,
      drivers: summary.drivers, marine: summary.marine,
    }
  }
  return { id, version, sourceAt, publishedAt, complete, segments, unresolved, missingZones, counts, drivers, marine }
}
