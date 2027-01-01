import { matchingActivity, publishActivity } from '@/lib/warnings/activity-publication'
import type { ActivitySnapshot } from '@/lib/warnings/activity'
import { continuationScope, selectActiveAlerts } from '@/lib/warnings/active-alerts'
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { applySourceMessage, displaySegments, type WarningDisplay, type WarningEventRecord } from '@/lib/bitwatch/lifecycle'
import { parseVtecFromParameters } from '@/lib/bitwatch/vtec'
import type { Database, Json } from '@/lib/supabase/types'
import {
  fetchActiveAlertsDetail,
  fetchNwsAlertPages,
  harmWarningCollectionUrl,
  type NWSAlertDetail,
} from '@/lib/services/nws-alerts-service'
import { HARM_WARNING_EVENTS } from '@/lib/services/severe-alert-filter'

const INGEST_ID = 'nws-alerts'
const OVERLAP_MS = 15 * 60 * 1000
const COLD_LOOKBACK_MS = 2 * 60 * 60 * 1000
const FRESH_MS = 3 * 60 * 1000
const LEASE_MS = 50_000
const SOURCE_MESSAGE_CHUNK = 50
export const INGEST_SUPABASE_TIMEOUT_MS = 20_000

// Keep the database filter compatible with trim() on stored provider labels,
// including nonbreaking spaces and the byte-order mark.
const EVENT_LABEL_PADDING = '[[:space:]\u00a0\u2007\u202f\ufeff]*'
const HARM_WARNING_EVENT_PATTERN = `^${EVENT_LABEL_PADDING}(${HARM_WARNING_EVENTS.join('|')})${EVENT_LABEL_PADDING}$`

const DAY_MS = 24 * 60 * 60 * 1000
/** Source messages are an audit trail; the desk reads warning events, not these. */
export const SOURCE_MESSAGE_RETENTION_DAYS = 30
/** Ended events stay long enough for /warnings/[id] links in sent emails to resolve. */
export const ENDED_EVENT_RETENTION_DAYS = 60

export type BitwatchFreshness = 'fresh' | 'retained' | 'delayed' | 'unavailable'

export type IngestRunResult = {
  ok: boolean
  skipped: boolean
  messages: number
  activeEvents: number
  watermark: string | null
  error?: string
  pruned?: { messages: number; events: number }
}

export function overlapStartIso(watermarkSent: string | null, nowMs: number): string {
  if (!watermarkSent) return new Date(nowMs - COLD_LOOKBACK_MS).toISOString()
  const t = new Date(watermarkSent).getTime()
  if (!Number.isFinite(t)) return new Date(nowMs - COLD_LOOKBACK_MS).toISOString()
  return new Date(t - OVERLAP_MS).toISOString()
}

export function chunkRows<T>(rows: T[], size: number): T[][] {
  if (size <= 0) return rows.length ? [rows] : []
  const chunks: T[][] = []
  for (let i = 0; i < rows.length; i += size) {
    chunks.push(rows.slice(i, i + size))
  }
  return chunks
}

export function nextWatermarkIso(current: string | null, sentTimes: string[]): string | null {
  let max = current ? new Date(current).getTime() : Number.NaN
  for (const sent of sentTimes) {
    const t = new Date(sent).getTime()
    if (!Number.isFinite(t)) continue
    if (!Number.isFinite(max) || t > max) max = t
  }
  return Number.isFinite(max) ? new Date(max).toISOString() : current
}

export function contentHash(detail: NWSAlertDetail): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        id: detail.id,
        sent: detail.sent,
        expires: detail.expires,
        description: detail.description,
        instruction: detail.instruction,
        geometry: detail.geometry,
        messageType: detail.messageType,
      }),
    )
    .digest('hex')
}

function toJson(value: unknown): Json {
  return value as Json
}

function sortBySent(details: NWSAlertDetail[]): NWSAlertDetail[] {
  return [...details].sort((a, b) => {
    const ta = new Date(a.sent).getTime()
    const tb = new Date(b.sent).getTime()
    const sa = Number.isFinite(ta) ? ta : 0
    const sb = Number.isFinite(tb) ? tb : 0
    return sa - sb
  })
}

export function foldSourceMessages(details: NWSAlertDetail[]): Map<string, WarningEventRecord> {
  let events = new Map<string, WarningEventRecord>()
  for (const detail of sortBySent(details)) {
    const vtecs = parseVtecFromParameters({ VTEC: detail.vtecRaw }, detail.description, detail.sent)
    events = applySourceMessage(events, {
      nwsId: detail.id,
      sent: detail.sent,
      capMessageType: detail.messageType,
      vtecs,
      display: detail,
    })
  }
  return events
}

// Carry a verified CAP identity across the moving overlap window. Only
// the same message or a direct reference in the same scope can reuse it.
function continuationFingerprint(scope: string, id: string): string {
  return createHash('sha256').update(JSON.stringify([scope, id])).digest('hex')
}

function alignContinuationYears(
  active: NWSAlertDetail[], history: NWSAlertDetail[], events: Map<string, WarningEventRecord>,
  previous: Record<string, string> = {},
): { aligned: NWSAlertDetail[]; origins: Record<string, string> } {
  const messages = new Map(history.map(message => [message.id, message]))
  const origins: Record<string, string> = {}
  const hasPrevious = Object.keys(previous).length > 0
  const aligned = active.map(alert => {
    if (alert.vtecAction !== 'CON' || alert.referenceIds?.length !== 1) return alert
    const reference = alert.referenceIds[0]
    const parent = messages.get(reference)
    if (!parent && !hasPrevious) return alert
    const scope = continuationScope(alert)
    if (!scope || scope.aligned) return alert
    if (parent && (parent.sender !== alert.sender || parent.event !== alert.event ||
        !(Date.parse(parent.sent) < Date.parse(alert.sent)))) return alert
    const key = continuationFingerprint(scope.key, alert.id)
    const parentKey = continuationFingerprint(scope.key, reference)
    const opening = parent?.vtecAction === 'NEW'
    const origin = opening ? parent.warningEventId : previous[key] ?? previous[parentKey]
    if (typeof origin !== 'string' || origin === alert.warningEventId || origin.slice(0, -4) !== alert.warningEventId.slice(0, -4)) return alert
    const raw = events.get(alert.warningEventId)
    const prior = events.get(origin)
    if (parent && !opening && continuationScope(parent)?.key !== scope.key) return alert
    if (prior) {
      if (raw || prior.status !== 'active' || prior.nwsId !== alert.id || prior.display.sent !== alert.sent ||
          prior.display.vtecAction !== 'CON' || prior.display.referenceIds?.[0] !== reference) return alert
    } else {
      // After the opening leaves history, folding can assign the sent year.
      // Drop that duplicate only when no new or terminal event competes.
      if (opening || history.some(item => item.warningEventId === alert.warningEventId &&
          (item.vtecAction !== 'CON' || continuationScope(item)?.key !== scope.key))) return alert
      if (raw && (raw.status !== 'active' || raw.terminalActions?.length || raw.nwsId !== alert.id ||
          raw.display.sent !== alert.sent || raw.display.referenceIds?.[0] !== reference)) return alert
      if (raw) events.delete(alert.warningEventId)
    }
    origins[key] = origin
    if (opening || previous[parentKey] === origin) origins[parentKey] = origin
    return { ...alert, warningEventId: origin }
  })
  return { aligned, origins }
}

export function reconcileWithActiveSnapshot(
  events: Map<string, WarningEventRecord>,
  active: NWSAlertDetail[],
  nowMs: number,
): Map<string, WarningEventRecord> {
  const activeIds = new Set(active.map((alert) => alert.warningEventId || alert.id))
  const next = new Map(events)
  const snapshotTrusted = active.length > 0
  for (const [id, event] of next) {
    if (event.status !== 'active') continue
    if (activeIds.has(id) || activeIds.has(event.nwsId) || active.some((a) => a.id === event.nwsId)) {
      continue
    }
    if (!snapshotTrusted) {
      const expires = new Date(event.display.expires).getTime()
      if (Number.isFinite(expires) && expires > nowMs) continue
      next.set(id, { ...event, status: 'ended', endedReason: event.endedReason ?? 'expired' })
      continue
    }
    next.set(id, { ...event, status: 'ended', endedReason: event.endedReason ?? 'reconciled' })
  }
  // The active endpoint already resolved revisions per geographic area. Keep
  // these independent messages together under a single lifecycle identity.
  const groups = new Map<string, NWSAlertDetail[]>()
  for (const alert of active) {
    const id = alert.warningEventId || alert.id
    const group = groups.get(id) ?? []
    group.push(alert)
    groups.set(id, group)
  }
  for (const [id, group] of groups) {
    const existing = next.get(id)
    const terminals = existing?.terminalActions ?? []
    // Without area identifiers a terminal revision cannot be narrowed to one segment.
    if (existing?.status === 'ended' && (!terminals.length ||
        terminals.some(a => !a.ugc?.length && !a.affectedZones?.length))) continue
    const surviving = terminals.length ? selectActiveAlerts([...group, ...terminals], nowMs) : group
    const [alert, ...additionalSegments] = surviving.sort((a, b) =>
      Date.parse(b.sent) - Date.parse(a.sent) || a.id.localeCompare(b.id))
    if (!alert) {
      if (existing) next.set(id, { ...existing, status: 'ended', endedReason: existing.endedReason ?? 'reconciled' })
      continue
    }
    next.set(id, {
      id,
      status: 'active',
      nwsId: alert.id,
      event: alert.event,
      display: { ...alert, warningEventId: id, ...(additionalSegments.length ? { additionalSegments } : {}) },
      endedReason: null,
    })
  }
  return next
}

export function postgrestInList(ids: string[]): string {
  return `(${ids.map((id) => `"${id.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`
}

/** Stay under Kong/PostgREST's ~8 KiB URL limit with headroom for the rest of the query. */
export const POSTGREST_IN_FILTER_MAX_CHARS = 6000

export function chunkIdsForPostgrestInFilter(
  ids: string[],
  maxChars = POSTGREST_IN_FILTER_MAX_CHARS,
): string[][] {
  const chunks: string[][] = []
  let current: string[] = []
  let encodedLength = 1
  for (const id of ids) {
    const encoded = `"${id.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    const extra = (current.length === 0 ? 0 : 1) + encoded.length
    if (current.length > 0 && encodedLength + extra + 1 > maxChars) {
      chunks.push(current)
      current = []
      encodedLength = 1
    }
    current.push(id)
    encodedLength += extra
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

/** PostgREST/Supabase default max-rows per request. Page past it or stale actives are skipped. */
export const ACTIVE_EVENT_SCAN_PAGE_SIZE = 1000

export async function listActiveWarningEventIds(
  supabase: SupabaseClient<Database>,
  pageSize = ACTIVE_EVENT_SCAN_PAGE_SIZE,
): Promise<string[]> {
  const ids: string[] = []
  for (let from = 0; ; from += pageSize) {
    const to = from + pageSize - 1
    const { data, error } = await supabase
      .from('bitwatch_warning_events')
      .select('id')
      .eq('status', 'active')
      .order('id', { ascending: true })
      .range(from, to)
    if (error) throw new Error(error.message)
    const page = ((data ?? []) as Array<{ id: string }>).map((row) => row.id).filter(Boolean)
    ids.push(...page)
    if (page.length < pageSize) break
  }
  return ids
}

async function expireStaleActiveEvents(
  supabase: SupabaseClient<Database>,
  keepIds: string[],
  nowIso: string,
  pageSize = ACTIVE_EVENT_SCAN_PAGE_SIZE,
): Promise<void> {
  const keep = new Set(keepIds)
  const staleIds = (await listActiveWarningEventIds(supabase, pageSize)).filter((id) => !keep.has(id))

  await endActiveEvents(supabase, staleIds, nowIso, 'reconciled')
}

// An empty feed cannot establish cancellation. Only end rows where every
// stored segment has independently reached its end or expiry. Scan before
// updating so pagination cannot skip rows as the active set shrinks.
async function reconcileEmptySnapshot(
  supabase: SupabaseClient<Database>, nowMs: number, nowIso: string,
): Promise<boolean> {
  const expired: string[] = []
  let survivors = false
  const pageSize = 100
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from('bitwatch_warning_events')
      .select('id,display').eq('status', 'active').order('id', { ascending: true })
      .range(from, from + pageSize - 1)
    if (error || !data) throw new Error(error?.message ?? 'Missing active event page')
    for (const { id, display } of data as unknown as Array<{ id: string; display: WarningDisplay }>) {
      if (display && displaySegments(display).every(segment =>
        Date.parse(segment.expires) <= nowMs || Date.parse(segment.ends) <= nowMs)) {
        expired.push(id)
      } else {
        survivors = true
      }
    }
    if (data.length < pageSize) break
  }
  await endActiveEvents(supabase, expired, nowIso, 'expired')
  return survivors
}

async function endActiveEvents(
  supabase: SupabaseClient<Database>, ids: string[], nowIso: string, reason: 'expired' | 'reconciled',
): Promise<void> {
  for (const chunk of chunkIdsForPostgrestInFilter(ids)) {
    const { error: updateError } = await supabase
      .from('bitwatch_warning_events')
      .update({ status: 'ended', ended_reason: reason, updated_at: nowIso } as never)
      .eq('status', 'active')
      .in('id', chunk)
    if (updateError) throw new Error(updateError.message)
  }
}

type IngestStateRow = {
  activity?: { continuationOrigins?: Record<string, string> } | null
  watermark_sent: string | null
  last_success_at: string | null
  lease_until: string | null
}

async function claimIngestLease(
  supabase: SupabaseClient<Database>,
  state: IngestStateRow | null,
  nowMs: number,
  nowIso: string,
): Promise<{ ok: true; skipped: boolean } | { ok: false; skipped: false; error: string }> {
  const leaseUntil = new Date(nowMs + LEASE_MS).toISOString()
  const leaseFields = {
    last_error: null,
    lease_until: leaseUntil,
    updated_at: nowIso,
  }

  if (!state) {
    const { error } = await supabase.from('bitwatch_ingest_state').insert({
      id: INGEST_ID,
      watermark_sent: null,
      last_success_at: null,
      ...leaseFields,
    } as never)
    if (error?.code === '23505') return { ok: true, skipped: true }
    if (error) return { ok: false, skipped: false, error: error.message }
    return { ok: true, skipped: false }
  }

  // PostgREST `.or()` treats `:` in a quoted ISO timestamp as a value
  // separator, so interpolating `nowIso` never matches an expired lease.
  // `lte.now` is evaluated server-side and reclaim works after a crash.
  //
  // Do not `.select()` after this UPDATE. PostgREST re-applies the `.or()`
  // filter to the RETURNING CTE; selecting only `id` makes Postgres look
  // for `lease_until` on a projection that does not have it. Even selecting
  // `lease_until` would fail the predicate because the row's new lease is
  // in the future. Count the updated rows instead.
  const { error, count } = await supabase
    .from('bitwatch_ingest_state')
    .update(leaseFields as never, { count: 'exact' })
    .eq('id', INGEST_ID)
    .or('lease_until.is.null,lease_until.lte.now')

  if (error) return { ok: false, skipped: false, error: error.message }
  if (count === 0) return { ok: true, skipped: true }
  return { ok: true, skipped: false }
}

/**
 * Deletes rows past their retention window. The Free plan caps the database
 * at 500 MB and these two tables grew ~3 MB/day with nothing removing rows
 * (2026-09-05 audit). Both deletes are index range scans that usually match
 * nothing; the first run after deploy clears the backlog in one statement.
 */
export async function pruneExpiredRows(
  supabase: SupabaseClient<Database>,
  nowMs = Date.now(),
): Promise<{ messages: number; events: number }> {
  const messageCutoff = new Date(nowMs - SOURCE_MESSAGE_RETENTION_DAYS * DAY_MS).toISOString()
  const eventCutoff = new Date(nowMs - ENDED_EVENT_RETENTION_DAYS * DAY_MS).toISOString()

  const { count: messages, error: messageError } = await supabase
    .from('bitwatch_source_messages')
    .delete({ count: 'exact' })
    .lt('observed_at', messageCutoff)
  if (messageError) throw new Error(messageError.message)

  const { count: events, error: eventError } = await supabase
    .from('bitwatch_warning_events')
    .delete({ count: 'exact' })
    .eq('status', 'ended')
    .lt('updated_at', eventCutoff)
  if (eventError) throw new Error(eventError.message)

  return { messages: messages ?? 0, events: events ?? 0 }
}

export async function runBitwatchIngest(
  supabase: SupabaseClient<Database>,
  nowMs = Date.now(),
): Promise<IngestRunResult> {
  const nowIso = new Date(nowMs).toISOString()
  const { data: stateRow, error: stateReadError } = await supabase
    .from('bitwatch_ingest_state')
    .select('watermark_sent, last_success_at, lease_until, activity')
    .eq('id', INGEST_ID)
    .maybeSingle()

  if (stateReadError) {
    return { ok: false, skipped: false, messages: 0, activeEvents: 0, watermark: null, error: stateReadError.message }
  }

  const state = (stateRow as IngestStateRow | null) ?? null
  const claimed = await claimIngestLease(supabase, state, nowMs, nowIso)
  if (!claimed.ok) {
    return { ok: false, skipped: false, messages: 0, activeEvents: 0, watermark: null, error: claimed.error }
  }
  if (claimed.skipped) {
    return {
      ok: true,
      skipped: true,
      messages: 0,
      activeEvents: 0,
      watermark: state?.watermark_sent ?? null,
    }
  }

  try {
    const start = overlapStartIso(state?.watermark_sent ?? null, nowMs)
    const collection = await fetchNwsAlertPages(harmWarningCollectionUrl(start))
    let sourceAt: string | null = null
    const active = await fetchActiveAlertsDetail({ onCollection: time => { sourceAt = time } })
    const events = foldSourceMessages(collection)
    const { aligned, origins } = alignContinuationYears(active, collection, events, state?.activity?.continuationOrigins)
    const folded = reconcileWithActiveSnapshot(events, aligned, nowMs)
    const activeEvents = [...folded.values()].filter(event => event.status === 'active')
    const foldedIds = [...folded.keys()]

    const eventRows = [...folded.values()].map((event) => ({
      id: event.id,
      nws_id: event.nwsId,
      event: event.event,
      status: event.status,
      ended_reason: event.endedReason,
      display: toJson(event.display),
      updated_at: nowIso,
    }))
    if (eventRows.length > 0) {
      const { error } = await supabase
        .from('bitwatch_warning_events')
        .upsert(eventRows as never, { onConflict: 'id' })
      if (error) throw new Error(error.message)
    }

    let storedSurvivors = false
    if (active.length === 0) {
      storedSurvivors = await reconcileEmptySnapshot(supabase, nowMs, nowIso)
    } else if (foldedIds.length > 0) {
      // `id=not.in.(...)` puts every keep-alive ID on the URL. A national
      // snapshot is tens of thousands of characters, Kong returns 400, and
      // ingest never writes last_success_at. Diff active rows in JS and
      // PATCH the stale IDs with chunked `id=in.(...)` filters instead.
      await expireStaleActiveEvents(supabase, foldedIds, nowIso)
    }

    const watermark = nextWatermarkIso(
      state?.watermark_sent ?? null,
      collection.map((item) => item.sent),
    )

    // An empty, validated collection can represent zero. If the independent
    // message feed still has unexpired events, keep them and withhold totals.
    const retained = storedSurvivors || (active.length === 0 && activeEvents.length > 0)
    const activity = publishActivity(activeEvents.flatMap(e => displaySegments(e.display)), nowIso, retained ? null : sourceAt)

    // Persist success before source messages. The desk only needs warning
    // events + last_success_at; a fat message upsert must not block freshness.
    const { error: doneError } = await supabase.from('bitwatch_ingest_state').upsert(
      {
        id: INGEST_ID,
        activity: { ...activity, retained, ...(Object.keys(origins).length ? { continuationOrigins: origins } : {}) },
        watermark_sent: watermark,
        last_success_at: nowIso,
        last_error: null,
        lease_until: nowIso,
        updated_at: nowIso,
      } as never,
      { onConflict: 'id' },
    )
    if (doneError) throw new Error(doneError.message)

    const messageRows = collection.map((detail) => ({
      nws_id: detail.id,
      sender: detail.sender,
      sent: detail.sent || nowIso,
      message_type: detail.messageType,
      event: detail.event,
      content_hash: contentHash(detail),
      warning_event_id: detail.warningEventId,
      payload: toJson(detail),
      observed_at: nowIso,
    }))
    for (const chunk of chunkRows(messageRows, SOURCE_MESSAGE_CHUNK)) {
      const { error } = await supabase
        .from('bitwatch_source_messages')
        .upsert(chunk as never, { onConflict: 'nws_id,sent' })
      if (error && error.code !== '23505') {
        console.error('[bitwatch-ingest]', error)
      }
    }

    // Retention runs last so a slow delete can never delay freshness or the
    // watermark, both persisted above.
    let pruned = { messages: 0, events: 0 }
    try {
      pruned = await pruneExpiredRows(supabase, nowMs)
    } catch (error) {
      console.error('[bitwatch-ingest] prune failed', error)
    }

    return {
      ok: true,
      skipped: false,
      messages: collection.length,
      activeEvents: activeEvents.length,
      watermark,
      pruned,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'ingest failed'
    await supabase.from('bitwatch_ingest_state').upsert(
      {
        id: INGEST_ID,
        watermark_sent: state?.watermark_sent ?? null,
        last_success_at: state?.last_success_at ?? null,
        last_error: message,
        lease_until: nowIso,
        updated_at: nowIso,
      } as never,
      { onConflict: 'id' },
    )
    return {
      ok: false,
      skipped: false,
      messages: 0,
      activeEvents: 0,
      watermark: state?.watermark_sent ?? null,
      error: message,
    }
  }
}

export async function loadCanonicalActiveAlerts(
  supabase: SupabaseClient<Database>,
  nowMs = Date.now(),
  { harmOnly = false }: { harmOnly?: boolean } = {},
): Promise<{ alerts: NWSAlertDetail[]; freshness: BitwatchFreshness; observedAt: string | null; confirmedAlerts?: NWSAlertDetail[]; activity?: ActivitySnapshot } | null> {
  const { data: state, error: stateError } = await supabase
    .from('bitwatch_ingest_state')
    .select(harmOnly ? 'last_success_at, last_error, retained:activity->>retained' : 'last_success_at, last_error, activity')
    .eq('id', INGEST_ID)
    .maybeSingle()

  if (stateError) return null

  const snapshot = state as {
    last_success_at?: string | null
    activity?: ActivitySnapshot & { retained?: boolean }
    retained?: string
  } | null
  const successAt = snapshot?.last_success_at
  if (!successAt) return null
  const observedMs = Date.parse(successAt)
  const age = nowMs - observedMs
  if (!Number.isFinite(age)) return null

  // The harm-only monitor reads one flag instead of the full national rollup.
  const publication = harmOnly ? undefined : snapshot.activity
  const checkWrites = !!publication || (harmOnly && snapshot.retained != null)
  // A concurrent write is different from an absent cache. Hold delivery
  // state while publication finishes, even if a retry would return zero.
  const inconsistent = harmOnly ? { alerts: [], freshness: 'unavailable' as const, observedAt: null } : null
  const confirmed = new Set<NWSAlertDetail>()
  let hasRetainedRows = harmOnly ? snapshot.retained === 'true' : publication?.retained === true
  const alerts: NWSAlertDetail[] = []
  for (let from = 0; ; from += ACTIVE_EVENT_SCAN_PAGE_SIZE) {
    const query = supabase
      .from('bitwatch_warning_events')
      .select(checkWrites ? 'display,updated_at' : 'display')
      .eq('status', 'active')
    if (harmOnly) query.filter('event', 'imatch', HARM_WARNING_EVENT_PATTERN)
    const { data, error } = await query.order('id', { ascending: true })
      .range(from, from + ACTIVE_EVENT_SCAN_PAGE_SIZE - 1)
    if (error || !data) return null
    for (const { display, updated_at } of data as unknown as Array<{ display: WarningDisplay; updated_at: string }>) {
      if (!display?.id) return null
      const segments = displaySegments(display)
      if (checkWrites) {
        const writtenMs = Date.parse(updated_at)
        // An incomplete ingest can intentionally retain earlier warnings.
        // Never combine a newer write or an unknown timestamp with this read.
        if (!Number.isFinite(writtenMs) || writtenMs > observedMs) return inconsistent
        if (writtenMs < observedMs) {
          if (!hasRetainedRows && publication?.complete !== false) return inconsistent
          hasRetainedRows = true
        } else if (harmOnly && hasRetainedRows) {
          // On an empty active feed, only the independent message stream
          // writes live rows at this ingest's timestamp.
          for (const segment of segments) confirmed.add(segment)
        }
      }
      alerts.push(...segments)
    }
    if (data.length < ACTIVE_EVENT_SCAN_PAGE_SIZE) break
  }

  const current = selectActiveAlerts(alerts, nowMs)
  return {
    alerts: current,
    ...(harmOnly && hasRetainedRows ? { confirmedAlerts: current.filter(alert => confirmed.has(alert)) } : {}),
    ...(publication && !hasRetainedRows ? { activity: matchingActivity(publication, successAt, alerts, current) } : {}),
    freshness: age > FRESH_MS ? 'delayed' : hasRetainedRows ? 'retained' : 'fresh',
    observedAt: hasRetainedRows ? null : successAt,
  }
}

export async function loadCanonicalAlertBySlug(
  supabase: SupabaseClient<Database>,
  slug: string,
): Promise<NWSAlertDetail | null> {
  const decoded = (() => {
    try {
      return decodeURIComponent(slug)
    } catch {
      return slug
    }
  })()

  const { data: byEventId } = await supabase
    .from('bitwatch_warning_events')
    .select('display')
    .eq('id', decoded)
    .maybeSingle()

  const fromEvent = (byEventId as { display?: WarningDisplay } | null)?.display
  if (fromEvent?.id) return displaySegments(fromEvent)[0]

  const nwsCandidates = decoded.startsWith('https://api.weather.gov/alerts/')
    ? [decoded]
    : [decoded, `https://api.weather.gov/alerts/${decoded}`]

  const { data: byNwsId } = await supabase
    .from('bitwatch_warning_events')
    .select('display')
    .in('nws_id', nwsCandidates)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const fromNwsId = (byNwsId as { display?: WarningDisplay } | null)?.display
  if (fromNwsId?.id) return displaySegments(fromNwsId)[0]

  // Independent CAP messages share a lifecycle row. Look up the exact
  // secondary message before trying the legacy abbreviated-id fallback.
  for (const id of nwsCandidates) {
    const { data } = await supabase
      .from('bitwatch_warning_events')
      .select('display')
      .contains('display', { additionalSegments: [{ id }] })
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const row = (data as { display?: WarningDisplay } | null)?.display
    const match = row?.additionalSegments?.find(segment => segment.id === id)
    if (match) return match
  }

  const { data: rows } = await supabase
    .from('bitwatch_warning_events')
    .select('id, nws_id')
    .order('updated_at', { ascending: false })
    .limit(500)

  const match = ((rows ?? []) as Array<{ id: string; nws_id: string }>).find((row) => {
    const nwsId = row.nws_id ?? ''
    return row.id === decoded || nwsId === decoded || nwsId.endsWith(decoded)
  })
  if (!match) return null

  const { data: matchedRow } = await supabase
    .from('bitwatch_warning_events')
    .select('display')
    .eq('id', match.id)
    .maybeSingle()

  const fromMatch = (matchedRow as { display?: WarningDisplay } | null)?.display
  return fromMatch?.id ? displaySegments(fromMatch)[0] : null
}
