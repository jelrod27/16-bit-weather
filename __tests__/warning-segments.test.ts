/** @jest-environment node */
import {
  ACTIVE_EVENT_SCAN_PAGE_SIZE,
  foldSourceMessages,
  loadCanonicalActiveAlerts,
  loadCanonicalAlertBySlug,
  reconcileWithActiveSnapshot,
} from '@/lib/bitwatch/ingest'
import { activeWarningDetails } from '@/lib/bitwatch/lifecycle'
import { mapNwsFeatureToDetail } from '@/lib/services/nws-alerts-service'
import { pointConfirmationKeys } from '@/lib/warnings/active-alerts'
import { splitLocalWarnings } from '@/lib/warnings/local-ranking'
import sample from '../planning/research/warning-center/wis-snapshot-2026-12-26.json'

const now = Date.parse(sample.clock)
const [ca, or] = sample.replaySubset.features.map(mapNwsFeatureToDetail)
const eventId = ca.warningEventId

function store(display: unknown, range = async (_from: number) => ({ data: [{ display }] })) {
  let lookup = false
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    range,
    in: (_field: string, ids: string[]) => { lookup = ids.includes(ca.id); return query },
    contains: () => { lookup = true; return query },
    limit: () => query,
    maybeSingle: async () => ({ data: lookup ? { display } : { last_success_at: sample.clock } }),
  }
  return { from: () => { lookup = false; return query } } as never
}

it.each([[ca, or], [or, ca]])('keeps both areas in one canonical event (order %#)', async (first, second) => {
  const events = reconcileWithActiveSnapshot(new Map(), [first, second], now)
  expect(events.size).toBe(1)
  expect(activeWarningDetails(events).map(a => a.id).sort()).toEqual([ca.id, or.id])
  const db = store(JSON.parse(JSON.stringify(events.get(eventId)?.display)))
  const canonical = await loadCanonicalActiveAlerts(db, now)
  expect(canonical?.alerts).toEqual([ca, or])
  for (const area of [ca, or]) {
    const { onYou } = splitLocalWarnings(canonical!.alerts, sample.testPin, new Set(pointConfirmationKeys(area)))
    expect(onYou).toEqual([area])
    expect(await loadCanonicalAlertBySlug(db, area.id)).toEqual(area)
  }
})

it('continues reading older single-message rows', async () => {
  expect((await loadCanonicalActiveAlerts(store(ca), now))?.alerts).toEqual([ca])
})

it('keeps the local warning when it appears after the database page limit', async () => {
  const fullPage = Array.from({ length: ACTIVE_EVENT_SCAN_PAGE_SIZE }, (_, index) => ({
    display: { ...or, id: String(index), warningEventId: String(index) },
  }))
  const db = store(ca, async from => ({ data: from === 0 ? fullPage : [{ display: ca }] }))
  const result = await loadCanonicalActiveAlerts(db, now)
  expect(result?.alerts).toHaveLength(ACTIVE_EVENT_SCAN_PAGE_SIZE + 1)
  expect(result?.alerts.at(-1)).toEqual(ca)
})

it('expires segments independently, even when the primary expires first', async () => {
  const short = { ...ca, expires: new Date(now + 1000).toISOString() }
  const events = reconcileWithActiveSnapshot(new Map(), [short, or], now)
  const db = store(events.get(eventId)?.display)
  expect((await loadCanonicalActiveAlerts(db, now + 1000))?.alerts).toEqual([or])
})

it('a cancellation only supersedes the matching area of a stale active snapshot', () => {
  const cancel = { ...ca, id: 'cancel', sent: sample.clock, messageType: 'Cancel',
    vtecRaw: ca.vtecRaw.map(v => v.replace('.CON.', '.CAN.')) }
  for (const history of [[cancel], [cancel, { ...or, sent: sample.clock }]]) {
    const events = reconcileWithActiveSnapshot(foldSourceMessages(history), [ca, or], now)
    expect(activeWarningDetails(events)).toEqual([or])
  }
})
