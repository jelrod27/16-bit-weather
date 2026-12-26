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
    complete: !!sourceAt && rows.length > 0 && new Set(rows.map(a => a.id)).size === rows.length }
}

export function matchingActivity(raw: unknown, observedAt: string, rows: NWSAlertDetail[]): ActivitySnapshot | undefined {
  const a = raw as ActivitySnapshot | null
  if (!a || a.version !== ACTIVITY_VERSION || a.id !== snapshotId(rows, new Date(observedAt).toISOString())) return
  const { id, version, sourceAt, publishedAt, complete, segments, unresolved, missingZones, counts, drivers, marine } = a
  return { id, version, sourceAt, publishedAt, complete, segments, unresolved, missingZones, counts, drivers, marine }
}
