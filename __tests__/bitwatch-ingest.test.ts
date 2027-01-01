/**
 * @jest-environment node
 */

import { GET } from '@/app/api/weather/alerts/route'
import { NextRequest } from 'next/server'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { coveringAlerts } from '@/lib/bitwatch/match'
import { trackedWarnings } from '@/lib/services/severe-alert-monitor-shared'
import { mergePointWarnings, splitLocalWarnings } from '@/lib/warnings/local-ranking'
import { pointConfirmationKeys } from '@/lib/warnings/active-alerts'
import { publishActivity } from '@/lib/warnings/activity-publication'
import { createClient } from '@supabase/supabase-js'
import {
  chunkIdsForPostgrestInFilter,
  listActiveWarningEventIds,
  loadCanonicalActiveAlerts,
  loadCanonicalAlertBySlug,
  POSTGREST_IN_FILTER_MAX_CHARS,
  runBitwatchIngest,
} from '@/lib/bitwatch/ingest'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import {
  fetchActiveAlertsDetail,
  fetchNwsAlertPages,
} from '@/lib/services/nws-alerts-service'
import type { Database } from '@/lib/supabase/types'

jest.mock('@/lib/supabase/service-role-client', () => ({ createServiceRoleSupabaseClient: jest.fn() }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn(async () => ({ allowed: true, headers: {} })),
}))
jest.mock('@/lib/services/nws-alerts-service', () => ({
  ...jest.requireActual('@/lib/services/nws-alerts-service'),
  fetchNwsAlertPages: jest.fn(),
  fetchActiveAlertsDetail: jest.fn(),
  harmWarningCollectionUrl: jest.fn(() => 'https://api.weather.gov/alerts'),
}))

const NEW_TOR = '/O.NEW.KLWX.TO.W.0023.260418T2100Z-260418T2200Z/'

function alert(
  partial: Partial<NWSAlertDetail> & Pick<NWSAlertDetail, 'id' | 'event' | 'sent'>,
): NWSAlertDetail {
  return {
    headline: partial.headline ?? partial.event,
    severity: 'Severe',
    urgency: 'Immediate',
    expires: '2026-04-18T22:00:00Z',
    areaDesc: 'Fairfax',
    effective: partial.sent,
    ends: '2026-04-18T22:00:00Z',
    description: 'Tornado warning',
    instruction: 'Take shelter.',
    certainty: 'Observed',
    response: 'Shelter',
    sender: 'w-nws.webmaster@noaa.gov',
    geometry: null,
    hazard: { maxHail: null, maxWind: null, source: null, damageThreat: null },
    messageType: 'Alert',
    warningEventId: partial.id,
    vtecAction: 'NEW',
    vtecRaw: [NEW_TOR],
    ugc: [],
    affectedZones: [],
    motion: null,
    ...partial,
  }
}

type UpsertCall = { table: string; rows: unknown[] }
type DeleteCall = { table: string; filters: Array<[string, string, string]> }
type EventStatus = 'active' | 'ended'
type QueryResult = {
  data: unknown
  error: { message: string } | null
  count: number | null
}

function createSupabase(
  state: {
    watermark_sent: string | null
    last_success_at: string | null
    lease_until: string | null
  } | null,
  seedEvents: Array<{ id: string; status: EventStatus; display?: NWSAlertDetail & { additionalSegments?: NWSAlertDetail[] } }> = [],
  options?: { failSourceMessages?: boolean; failPrune?: boolean },
) {
  const orFilters: string[] = []
  const upserts: UpsertCall[] = []
  const deletes: DeleteCall[] = []
  const inFilters: string[][] = []
  const notInFilters: string[] = []
  const ranges: Array<[number, number]> = []
  const events = new Map(seedEvents.map((row) => [row.id, row.status]))

  const displays = new Map(seedEvents.map(row => [row.id, row.display]))
  const from = (table: string) => {
    let orFilter: string | undefined
    let selected: string | undefined
    let op: 'select' | 'update' | 'delete' | null = null
    let notInValue: string | undefined
    let inValues: string[] | undefined
    let rangeFrom: number | undefined
    let rangeTo: number | undefined
    let filters: Array<[string, string, string]> = []
    const builder: Record<string, unknown> = {}
    const self = () => builder
    const leaseUpdateResult = (): QueryResult => {
      // PostgREST re-applies `.or()` to the RETURNING CTE. Selecting `id`
      // makes `lease_until` missing on that CTE — the production outage.
      if (selected) {
        return {
          data: null,
          error: { message: 'column bitwatch_ingest_state.lease_until does not exist' },
          count: null,
        }
      }
      // Quoted ISO timestamps split on `:` and never match.
      if (orFilter && (/lte\."/.test(orFilter) || /T\d{2}:\d{2}/.test(orFilter))) {
        return { data: null, error: null, count: 0 }
      }
      const held =
        Boolean(state?.lease_until) &&
        Date.parse(state!.lease_until!) > Date.parse('2026-08-23T22:00:00.000Z')
      return { data: null, error: null, count: held ? 0 : 1 }
    }
    const resolveQuery = (): QueryResult => {
      if (table === 'bitwatch_ingest_state' && op === 'update') {
        return leaseUpdateResult()
      }
      if (table === 'bitwatch_warning_events' && op === 'select') {
        let rows = [...events.entries()]
          .filter(([, status]) => status === 'active')
          .map(([id]) => selected?.includes('display') ? { id, display: displays.get(id) } : { id })
          .sort((a, b) => a.id.localeCompare(b.id))
        if (rangeFrom !== undefined && rangeTo !== undefined) {
          rows = rows.slice(rangeFrom, rangeTo + 1)
        }
        return {
          data: rows,
          error: null,
          count: null,
        }
      }
      if (table === 'bitwatch_warning_events' && op === 'update') {
        if (notInValue) {
          notInFilters.push(notInValue)
          if (notInValue.length > 8192) {
            return { data: null, error: { message: 'Bad Request' }, count: null }
          }
        }
        if (inValues) {
          inFilters.push(inValues)
          for (const id of inValues) {
            if (events.get(id) === 'active') events.set(id, 'ended')
          }
        }
        return { data: null, error: null, count: inValues?.length ?? 0 }
      }
      if (op === 'delete') {
        deletes.push({ table, filters })
        if (options?.failPrune) {
          return { data: null, error: { message: 'prune failed' }, count: null }
        }
        return { data: null, error: null, count: table === 'bitwatch_source_messages' ? 3 : 2 }
      }
      return { data: null, error: null, count: null }
    }
    Object.assign(builder, {
      select: (columns?: string) => {
        op = 'select'
        selected = columns ?? '*'
        return builder
      },
      eq: (column: string, value: string) => {
        filters.push([column, 'eq', value])
        return builder
      },
      filter: (_column: string, operator: string, value: string) => {
        if (operator === 'not.in') notInValue = value
        return builder
      },
      in: (_column: string, values: string[]) => {
        inValues = values
        return builder
      },
      order: self,
      range: (from: number, to: number) => {
        rangeFrom = from
        rangeTo = to
        ranges.push([from, to])
        return builder
      },
      or: (filter: string) => {
        orFilter = filter
        orFilters.push(filter)
        return builder
      },
      insert: () => Promise.resolve({ error: null }),
      update: () => {
        op = 'update'
        selected = undefined
        return builder
      },
      delete: () => {
        op = 'delete'
        return builder
      },
      lt: (column: string, value: string) => {
        filters.push([column, 'lt', value])
        return builder
      },
      upsert: (payload: unknown) => {
        const rows = Array.isArray(payload) ? payload : [payload]
        upserts.push({ table, rows })
        if (options?.failSourceMessages && table === 'bitwatch_source_messages') {
          return Promise.resolve({
            error: { message: 'payload too large', code: '57014' },
          })
        }
        if (table === 'bitwatch_warning_events') {
          for (const row of rows as Array<{ id?: string; status?: EventStatus }>) {
            if (row.id && row.status) events.set(row.id, row.status)
          }
        }
        return Promise.resolve({ error: null })
      },
      maybeSingle: () => {
        if (orFilter !== undefined) {
          return Promise.resolve(leaseUpdateResult())
        }
        return Promise.resolve({ data: state, error: null })
      },
      then: (
        resolve: (value: QueryResult) => unknown,
        reject: (reason: unknown) => unknown,
      ) => Promise.resolve(resolveQuery()).then(resolve, reject),
    })
    return builder
  }

  return { from, orFilters, upserts, deletes, inFilters, notInFilters, events, ranges }
}

describe('runBitwatchIngest', () => {
  const tornado = alert({
    id: 'https://api.weather.gov/alerts/urn:oid:tornado-1',
    event: 'Tornado Warning',
    sent: '2026-04-18T21:00:00Z',
  })

  beforeEach(() => {
    jest.mocked(fetchNwsAlertPages).mockReset().mockResolvedValue([tornado])
    jest.mocked(fetchActiveAlertsDetail).mockReset().mockResolvedValue([tornado])
  })

  describe('year boundary between the active snapshot and source history', () => {
    const ends = '2027-01-01T00:15:00Z'
    const opening = alert({
      id: 'opening', event: 'Tornado Warning', sent: '2026-12-31T23:46:00Z', ends, expires: ends,
      warningEventId: 'KLWX.TO.W.0023.2026', vtecRaw: ['/O.NEW.KLWX.TO.W.0023.261231T2346Z-270101T0015Z/'],
    })
    const continuation = alert({
      id: 'continuation', event: opening.event, sent: '2027-01-01T00:00:00Z', ends, expires: ends,
      warningEventId: 'KLWX.TO.W.0023.2027', messageType: 'Update', referenceIds: [opening.id],
      vtecAction: 'CON', vtecRaw: ['/O.CON.KLWX.TO.W.0023.000000T0000Z-270101T0015Z/'],
    })

    async function ingest(time: string, active: NWSAlertDetail[], sourceAt = time) {
      jest.mocked(fetchNwsAlertPages).mockResolvedValue([...active.filter(alert => alert.id !== opening.id), opening])
      jest.mocked(fetchActiveAlertsDetail).mockImplementation(async options => {
        options?.onCollection?.(sourceAt)
        return active
      })
      const supabase = createSupabase({ watermark_sent: null, last_success_at: null, lease_until: null })
      const result = await runBitwatchIngest(supabase as never, Date.parse(time))
      expect(result.ok).toBe(true)
      return {
        rows: supabase.upserts.find(call => call.table === 'bitwatch_warning_events')?.rows,
        state: supabase.upserts.find(call => call.table === 'bitwatch_ingest_state')?.rows[0],
      }
    }

    it.each(['02', '06', '10'])('counts the linked midnight continuation once at 00:%s UTC', async minute => {
      const { rows, state } = await ingest('2027-01-01T00:' + minute + ':43Z', [continuation])
      expect(rows).toMatchObject([
        { id: opening.warningEventId, display: { id: continuation.id, warningEventId: opening.warningEventId } },
      ])
      expect(state).toMatchObject({ activity: { complete: true, segments: 1, counts: { warning: 1 } } })
      expect(continuation.warningEventId).toBe('KLWX.TO.W.0023.2027')
    })

    it('keeps a polygonless December warning active when the point feed has a later continuation', async () => {
      const current = { ...continuation, ugc: ['VAC059'] }
      const { rows } = await ingest('2027-01-01T00:02:43Z', [current])
      const canonical = (rows?.[0] as { display: NWSAlertDetail }).display
      const point = { ...current, id: 'next', sent: '2027-01-01T00:03:00Z', referenceIds: [current.id] }
      const previous = new Set([opening.warningEventId])
      const track = (revision: NWSAlertDetail) => {
        const keys = new Set(pointConfirmationKeys(revision))
        const matches = coveringAlerts(38.85, -77.3, [canonical], keys)
        return { matches, ...trackedWarnings(matches, [canonical], previous, keys) }
      }
      for (const referenceIds of [[current.id], [opening.id]]) {
        expect(track({ ...point, referenceIds })).toMatchObject({
          matches: [canonical], currentIds: [opening.warningEventId], endedCandidates: [],
        })
      }
      // A gap in CAP references cannot prove a match or an end.
      expect(track({ ...point, referenceIds: [] })).toMatchObject({
        matches: [], currentIds: [opening.warningEventId], endedCandidates: [],
      })
      for (const other of [
        { ...point, ugc: ['VAC001'] },
        { ...point, ugc: [] },
        { ...point, vtecAction: 'NEW', vtecRaw: ['/O.NEW.KLWX.TO.W.0023.270101T0003Z-270101T0015Z/'] },
      ]) {
        expect(track(other)).toMatchObject({ matches: [], currentIds: [], endedCandidates: [opening.warningEventId] })
      }
    })

    it('keeps only the latest linked revision on the homepage and Warning Center', async () => {
      const current = { ...continuation, ugc: ['VAC059'] }
      const { rows } = await ingest('2027-01-01T00:02:43Z', [current])
      const canonical = (rows?.[0] as { display: NWSAlertDetail }).display
      const next = { ...current, id: 'next', sent: '2027-01-01T00:03:00Z', referenceIds: [current.id] }
      const pin = { lat: 38.85, lon: -77.3 }
      jest.useFakeTimers().setSystemTime(Date.parse('2027-01-01T00:04:00Z'))
      try {
        for (const point of [current, next]) {
          const merged = mergePointWarnings([point], [canonical], pin, false)
          expect(merged.records.map(a => a.id)).toEqual([point.id])
          expect(splitLocalWarnings(merged.current, pin, merged.keys).onYou).toMatchObject([
            { id: point.id, warningEventId: opening.warningEventId },
          ])
        }
        const unzoned = { ...canonical, ugc: [] }
        expect(mergePointWarnings([continuation], [unzoned], pin, false).records).toEqual([unzoned])
        expect(mergePointWarnings([{ ...next, ugc: [] }], [unzoned], pin, false).records).toHaveLength(2)
        const other = { ...next, ugc: ['VAC001'] }
        const separate = mergePointWarnings([other], [canonical], pin, false)
        expect(separate.records).toHaveLength(2)
        expect(splitLocalWarnings(separate.current, pin, separate.keys).onYou).toEqual([other])
      } finally {
        jest.useRealTimers()
      }
    })

    it('retains a proven origin when the opening leaves the overlap window', async () => {
      const { state } = await ingest('2027-01-01T00:02:43Z', [continuation])
      const supabase = createSupabase({
        ...(state as NonNullable<Parameters<typeof createSupabase>[0]>),
        watermark_sent: '2027-01-01T00:03:00Z', lease_until: null,
      })
      jest.mocked(fetchNwsAlertPages).mockResolvedValue([continuation])
      const result = await runBitwatchIngest(supabase as never, Date.parse('2027-01-01T00:04:43Z'))
      expect(result.ok).toBe(true)
      expect(supabase.upserts.find(call => call.table === 'bitwatch_warning_events')?.rows).toMatchObject([
        { id: opening.warningEventId, display: { id: continuation.id, warningEventId: opening.warningEventId } },
      ])
    })

    it('follows a direct reference to a verified continuation after the opening leaves history', async () => {
      const first = { ...continuation, ugc: ['VAC059'] }
      const { state } = await ingest('2027-01-01T00:02:43Z', [first])
      const second = { ...first, id: 'second', referenceIds: [first.id], sent: '2027-01-01T00:04:00Z' }
      const sharedOpening = { ...second, referenceIds: [opening.id] }
      for (const history of [[first, second], [second], [sharedOpening]]) {
        const supabase = createSupabase({
          ...(state as NonNullable<Parameters<typeof createSupabase>[0]>),
          watermark_sent: '2027-01-01T00:03:00Z', lease_until: null,
        })
        jest.mocked(fetchNwsAlertPages).mockResolvedValue(history)
        jest.mocked(fetchActiveAlertsDetail).mockResolvedValue([history[history.length - 1]])
        await runBitwatchIngest(supabase as never, Date.parse('2027-01-01T00:04:43Z'))
        const events = supabase.upserts.find(call => call.table === 'bitwatch_warning_events')
        expect(events?.rows).toMatchObject([
          { id: opening.warningEventId, display: { id: second.id, warningEventId: opening.warningEventId } },
        ])
      }
    })

    it('does not advance the source clock to recover the stale first attempt', async () => {
      const sourceAt = '2027-01-01T00:02:30Z'
      const { state } = await ingest('2027-01-01T00:05:43Z', [continuation], sourceAt)
      expect(state).toMatchObject({ activity: { sourceAt, counts: { warning: 1 } } })
    })

    it('withholds certification if the continuation has no link to the opening', async () => {
      const { state } = await ingest('2027-01-01T00:02:43Z', [{ ...continuation, referenceIds: [] }])
      expect(state).toMatchObject({ activity: { complete: false } })
    })

    it('keeps a new January warning with a reused number separate', async () => {
      const january = { ...opening, id: 'new', sent: continuation.sent, effective: continuation.sent,
        warningEventId: continuation.warningEventId, vtecRaw: ['/O.NEW.KLWX.TO.W.0023.270101T0000Z-270101T0015Z/'] }
      const { state } = await ingest('2027-01-01T00:02:43Z', [opening, january])
      expect(state).toMatchObject({ activity: { complete: true, segments: 2, counts: { warning: 2 } } })
    })
  })

  it('publishes a timestamped empty national collection when there are no surviving events', async () => {
    const time = '2026-04-18T21:00:00Z'
    jest.mocked(fetchNwsAlertPages).mockResolvedValue([])
    jest.mocked(fetchActiveAlertsDetail).mockImplementation(async options => {
      options?.onCollection?.(time)
      return []
    })
    const supabase = createSupabase({ watermark_sent: null, last_success_at: null, lease_until: null })
    const result = await runBitwatchIngest(supabase as never, Date.parse(time))
    expect(result.ok).toBe(true)
    const state = supabase.upserts.find(call => call.table === 'bitwatch_ingest_state')
    expect(state?.rows[0]).toMatchObject({ activity: { complete: true, sourceAt: time, segments: 0, counts: { warning: 0 } } })
    expect(publishActivity([], time, null).complete).toBe(false)
    expect(publishActivity([], time, 'malformed').complete).toBe(false)
  })

  it.each([true, false])('ends only fully expired stored events on empty runs (survivor=%s)', async survivor => {
    const time = '2026-04-18T21:30:00Z'
    jest.mocked(fetchNwsAlertPages).mockResolvedValue([])
    jest.mocked(fetchActiveAlertsDetail).mockImplementation(async options => {
      options?.onCollection?.(time)
      return []
    })
    const expired = { ...tornado, expires: time }
    const second = survivor ? tornado : { ...tornado, ends: time }
    const supabase = createSupabase({ watermark_sent: null, last_success_at: null, lease_until: null }, [
      ...Array.from({ length: 100 }, (_, i) => ({ id: 'expired-' + i, status: 'active' as const, display: expired })),
      { id: 'multi', status: 'active', display: { ...expired, additionalSegments: [second] } },
    ])
    const result = await runBitwatchIngest(supabase as never, Date.parse(time))
    expect(result.ok).toBe(true)
    expect(supabase.ranges).toEqual([[0, 99], [100, 199]])
    expect([...supabase.events.values()].filter(s => s === 'ended')).toHaveLength(survivor ? 100 : 101)
    expect(supabase.events.get('multi')).toBe(survivor ? 'active' : 'ended')
    const state = supabase.upserts.find(call => call.table === 'bitwatch_ingest_state')
    expect(state?.rows[0]).toMatchObject({ activity: { complete: !survivor, sourceAt: survivor ? null : time } })
  })

  it.each(['shadow', 'full'])('serves retained warnings without retrying an empty upstream in %s', async mode => {
    const env = process.env
    process.env = { ...env, VERCEL_ENV: 'preview', US_ALERT_ACTIVITY_MODE: mode }
    const time = '2026-04-18T21:30:00Z'
    jest.useFakeTimers().setSystemTime(Date.parse(time))
    try {
      jest.mocked(fetchNwsAlertPages).mockResolvedValue([])
      jest.mocked(fetchActiveAlertsDetail).mockImplementation(async options => {
        options?.onCollection?.(time)
        return []
      })
      const saved = { id: 'retained', status: 'active' as const, display: tornado }
      const store = createSupabase({ watermark_sent: null, last_success_at: null, lease_until: null }, [saved])
      expect((await runBitwatchIngest(store as never)).ok).toBe(true)
      const state = store.upserts.find(call => call.table === 'bitwatch_ingest_state')?.rows[0]
      expect(state).toMatchObject({ activity: { complete: false, retained: true } })
      const client = createClient<Database>('https://alerts-test.supabase.co', 'test-key', {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: async input => Response.json(String(input).includes('bitwatch_ingest_state')
          ? [state] : store.events.get(saved.id) === 'active' ? [{ ...saved, updated_at: tornado.sent }] : []) },
      })
      jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(client)
      const response = await GET(new NextRequest('http://localhost/api/weather/alerts?detail=1'))
      const body = await response.json()
      expect(response.status).toBe(200)
      expect(body.alerts).toEqual([tornado])
      expect(body.freshness).toBe('retained')
      expect(body.activityMode).toBe(mode)
      expect(body.activity).toBeUndefined()
      expect(fetchActiveAlertsDetail).toHaveBeenCalledTimes(1)
      jest.setSystemTime(Date.parse(tornado.expires))
      expect((await loadCanonicalActiveAlerts(client))?.alerts).toEqual([])
    } finally {
      process.env = env
      jest.useRealTimers()
      jest.mocked(createServiceRoleSupabaseClient).mockReset()
    }
  })

  it('reclaims an expired lease and writes warning events', async () => {
    const supabase = createSupabase({
      watermark_sent: null,
      last_success_at: null,
      lease_until: '2026-08-18T20:07:56.414Z',
    })

    const result = await runBitwatchIngest(supabase as never, Date.parse('2026-08-23T22:00:00.000Z'))

    expect(result.skipped).toBe(false)
    expect(result.ok).toBe(true)
    expect(supabase.orFilters.some((filter) => filter.includes('lte.now'))).toBe(true)
    expect(
      supabase.upserts.some(
        (call) => call.table === 'bitwatch_warning_events' && call.rows.length >= 1,
      ),
    ).toBe(true)
  })

  it('persists source messages and warning events in one upsert each', async () => {
    const second = alert({
      id: 'https://api.weather.gov/alerts/urn:oid:tornado-2',
      event: 'Tornado Warning',
      sent: '2026-04-18T21:05:00Z',
      vtecRaw: ['/O.NEW.KLWX.TO.W.0024.260418T2105Z-260418T2200Z/'],
    })
    jest.mocked(fetchNwsAlertPages).mockResolvedValue([tornado, second])
    jest.mocked(fetchActiveAlertsDetail).mockResolvedValue([tornado, second])

    const supabase = createSupabase({
      watermark_sent: null,
      last_success_at: null,
      lease_until: null,
    })

    const result = await runBitwatchIngest(supabase as never, Date.parse('2026-08-23T22:00:00.000Z'))

    expect(result.ok).toBe(true)
    expect(result.messages).toBe(2)
    const messageCalls = supabase.upserts.filter((call) => call.table === 'bitwatch_source_messages')
    const eventCalls = supabase.upserts.filter((call) => call.table === 'bitwatch_warning_events')
    expect(messageCalls).toHaveLength(1)
    expect(messageCalls[0]?.rows).toHaveLength(2)
    expect(eventCalls).toHaveLength(1)
    expect(eventCalls[0]?.rows.length).toBeGreaterThanOrEqual(1)
  })

  it('skips when another worker still holds the lease', async () => {
    const supabase = createSupabase({
      watermark_sent: '2026-08-23T21:59:00.000Z',
      last_success_at: '2026-08-23T21:59:00.000Z',
      lease_until: '2026-08-23T22:00:50.000Z',
    })

    const result = await runBitwatchIngest(supabase as never, Date.parse('2026-08-23T22:00:00.000Z'))

    expect(result).toEqual({
      ok: true,
      skipped: true,
      messages: 0,
      activeEvents: 0,
      watermark: '2026-08-23T21:59:00.000Z',
    })
    expect(supabase.upserts).toHaveLength(0)
  })

  it('expires stale active events without a PostgREST not.in URL over 8 KiB', async () => {
    const live = Array.from({ length: 400 }, (_, i) => {
      const etn = String(i + 1).padStart(4, '0')
      return alert({
        id: `https://api.weather.gov/alerts/urn:oid:tornado-${etn}`,
        event: 'Tornado Warning',
        sent: '2026-04-18T21:00:00Z',
        vtecRaw: [`/O.NEW.KLWX.TO.W.${etn}.260418T2100Z-260418T2200Z/`],
      })
    })
    jest.mocked(fetchNwsAlertPages).mockResolvedValue(live)
    jest.mocked(fetchActiveAlertsDetail).mockResolvedValue(live)

    const staleId = 'KOLD.SV.W.9999.2026'
    const supabase = createSupabase(
      {
        watermark_sent: null,
        last_success_at: null,
        lease_until: null,
      },
      [{ id: staleId, status: 'active' }],
    )

    const result = await runBitwatchIngest(supabase as never, Date.parse('2026-08-23T22:00:00.000Z'))

    expect(result.ok).toBe(true)
    expect(result.error).toBeUndefined()
    expect(supabase.notInFilters).toEqual([])
    expect(supabase.inFilters.flat()).toContain(staleId)
    expect(supabase.events.get(staleId)).toBe('ended')
    expect(supabase.ranges[0]).toEqual([0, 999])
  })

  it('records last_success_at even when source-message upserts fail', async () => {
    const supabase = createSupabase(
      {
        watermark_sent: null,
        last_success_at: null,
        lease_until: null,
      },
      [],
      { failSourceMessages: true },
    )

    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const result = await runBitwatchIngest(supabase as never, Date.parse('2026-08-23T22:00:00.000Z'))

    expect(result.ok).toBe(true)
    const stateWrites = supabase.upserts.filter((call) => call.table === 'bitwatch_ingest_state')
    expect(stateWrites.some((call) => (call.rows[0] as { last_success_at?: string }).last_success_at)).toBe(
      true,
    )
    errorSpy.mockRestore()
  })

  it('prunes expired source messages and ended events after a run', async () => {
    const nowMs = Date.parse('2026-09-05T20:00:00.000Z')
    ;(fetchNwsAlertPages as jest.Mock).mockResolvedValue([])
    ;(fetchActiveAlertsDetail as jest.Mock).mockResolvedValue([])
    const supabase = createSupabase(null)

    const result = await runBitwatchIngest(supabase as never, nowMs)

    expect(result.ok).toBe(true)
    expect(result.pruned).toEqual({ messages: 3, events: 2 })
    expect(supabase.deletes).toEqual([
      {
        table: 'bitwatch_source_messages',
        filters: [['observed_at', 'lt', '2026-08-06T20:00:00.000Z']],
      },
      {
        table: 'bitwatch_warning_events',
        filters: [
          ['status', 'eq', 'ended'],
          ['updated_at', 'lt', '2026-07-07T20:00:00.000Z'],
        ],
      },
    ])
  })

  it('does not fail the run when pruning fails', async () => {
    const nowMs = Date.parse('2026-09-05T20:00:00.000Z')
    ;(fetchNwsAlertPages as jest.Mock).mockResolvedValue([])
    ;(fetchActiveAlertsDetail as jest.Mock).mockResolvedValue([])
    const supabase = createSupabase(null, [], { failPrune: true })
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})

    const result = await runBitwatchIngest(supabase as never, nowMs)

    expect(result.ok).toBe(true)
    expect(result.pruned).toEqual({ messages: 0, events: 0 })
    expect(errorSpy).toHaveBeenCalledWith('[bitwatch-ingest] prune failed', expect.anything())
    errorSpy.mockRestore()
  })
})

describe('listActiveWarningEventIds', () => {
  it('pages past a PostgREST max-rows window so stale IDs are not dropped', async () => {
    const seed = Array.from({ length: 5 }, (_, i) => ({
      id: `KOLD.SV.W.${String(i + 1).padStart(4, '0')}.2026`,
      status: 'active' as const,
    }))
    const supabase = createSupabase(
      {
        watermark_sent: null,
        last_success_at: null,
        lease_until: null,
      },
      seed,
    )

    const ids = await listActiveWarningEventIds(supabase as never, 2)

    expect(ids).toEqual(seed.map((row) => row.id).sort())
    expect(supabase.ranges).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ])
  })
})

describe('chunkIdsForPostgrestInFilter', () => {
  it('keeps each encoded in() list under the PostgREST URL budget', () => {
    const ids = Array.from({ length: 400 }, (_, i) => `KLWX.TO.W.${String(i).padStart(4, '0')}.2026`)
    const chunks = chunkIdsForPostgrestInFilter(ids)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.flat()).toEqual(ids)
    for (const chunk of chunks) {
      const encoded = `(${chunk.map((id) => `"${id}"`).join(',')})`
      expect(encoded.length).toBeLessThanOrEqual(POSTGREST_IN_FILTER_MAX_CHARS)
    }
  })
})

describe('canonical active alert reads', () => {
  const now = Date.parse('2026-04-18T21:15:00Z')
  const observedAt = '2026-04-18T21:14:00Z'
  const tornado = alert({ id: 'tornado', event: 'Tornado Warning', sent: observedAt })
  const winter = alert({ id: 'winter', event: 'Winter Storm Warning', sent: observedAt })

  function makeClient(respond: (query: URLSearchParams) => Response, activity?: unknown) {
    const fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input))
      return url.pathname.endsWith('/bitwatch_ingest_state')
        ? Response.json([{ last_success_at: observedAt, activity }])
        : respond(url.searchParams)
    })
    const client = createClient<Database>('https://alerts-test.supabase.co', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { retry: false },
      global: { fetch },
    })
    const warningQuery = () => new URL(String(fetch.mock.calls[1][0])).searchParams
    return { client, warningQuery }
  }

  it('verifies the complete store before projecting the still-active segments', async () => {
    const expired = { ...tornado, warningEventId: 'KLWX.TO.W.0023.2026', expires: '2026-04-18T21:14:30Z' }
    const kept = { ...winter, warningEventId: 'KLWX.WS.W.0011.2026' }
    const rows = [expired, kept]
    const activity = publishActivity(rows, observedAt, observedAt)
    const read = (stored: NWSAlertDetail[], complete: boolean) => {
      const { client } = makeClient(() => Response.json(stored.map(display => ({ display, updated_at: observedAt }))),
        { ...activity, complete })
      return loadCanonicalActiveAlerts(client, now)
    }
    const current = await read(rows, true)
    expect(current?.alerts).toEqual([kept])
    expect(current?.activity).toMatchObject({
      segments: 1, counts: { warning: 1 }, drivers: [{ ids: [kept.id] }], complete: true,
      sourceAt: observedAt, publishedAt: observedAt, id: publishActivity([kept], observedAt, observedAt).id,
    })
    expect(current?.activity).not.toHaveProperty('members')
    expect((await read([kept], true))?.activity).toBeUndefined()
    expect((await read(rows, false))?.activity?.complete).toBeFalsy()
  })

  it('rejects mismatched rows for complete publications and newer writes during incomplete ones', async () => {
    const activity = publishActivity([tornado], observedAt, observedAt)
    for (const [complete, updated_at] of [[true, '2026-04-18T21:13:00Z'], [false, '2026-04-18T21:14:30Z'], [false, 'invalid']]) {
      const { client } = makeClient(() => Response.json([{ display: tornado, updated_at }]), { ...activity, complete })
      expect(await loadCanonicalActiveAlerts(client, now)).toBeNull()
    }
  })

  it('checks retained status for the monitor without downloading the national publication', async () => {
    const fetch = jest.fn(async (input: RequestInfo | URL) => String(input).includes('bitwatch_ingest_state')
      ? Response.json([{ last_success_at: observedAt, retained: 'true' }])
      : Response.json([{ display: tornado, updated_at: '2026-04-18T21:10:00Z' }]))
    const client = createClient<Database>('https://alerts-test.supabase.co', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
    })
    const result = await loadCanonicalActiveAlerts(client, now, { harmOnly: true })
    expect(result?.freshness).toBe('retained')
    expect(result?.alerts).toEqual([tornado])
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('select')).toBe('last_success_at,last_error,retained:activity->>retained')
  })

  it('separates fresh harm messages from retained rows and rejects writes ahead of publication', async () => {
    const read = (retained: string, updated_at: string) => {
      const fetch = async (input: RequestInfo | URL) => String(input).includes('bitwatch_ingest_state')
        ? Response.json([{ last_success_at: observedAt, retained }])
        : Response.json([{ display: tornado, updated_at }, { display: winter, updated_at: '2026-04-18T21:10:00Z' }])
      const client = createClient<Database>('https://alerts-test.supabase.co', 'test-key', {
        auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
      })
      return loadCanonicalActiveAlerts(client, now, { harmOnly: true })
    }
    expect(await read('true', observedAt)).toMatchObject({
      freshness: 'retained', alerts: [tornado, winter], confirmedAlerts: [tornado],
    })
    expect(await read('false', '2026-04-18T21:14:30Z')).toMatchObject({ freshness: 'unavailable', alerts: [] })
  })

  it('requests only harm warnings before downloading display payloads', async () => {
    const { client, warningQuery } = makeClient(params => Response.json(
      (params.has('event') ? [tornado] : [tornado, winter]).map(display => ({ display })),
    ))

    const result = await loadCanonicalActiveAlerts(client, now, { harmOnly: true })

    expect(warningQuery().get('status')).toBe('eq.active')
    expect(warningQuery().get('select')).toBe('display')
    expect(warningQuery().get('event')).toMatch(/^imatch\..*Tornado Warning\|Severe Thunderstorm Warning\|Flash Flood Warning/)
    expect(result).toEqual({ alerts: [tornado], freshness: 'fresh', observedAt })
  })

  it('returns a fresh empty result when the filter matches no warnings', async () => {
    const { client } = makeClient(() => Response.json([]))
    await expect(loadCanonicalActiveAlerts(client, now, { harmOnly: true })).resolves.toEqual({
      alerts: [], freshness: 'fresh', observedAt,
    })
  })

  it('keeps the public national query unfiltered by default', async () => {
    const { client, warningQuery } = makeClient(() => Response.json([tornado, winter].map(display => ({ display }))))
    const result = await loadCanonicalActiveAlerts(client, now)

    expect(warningQuery().has('event')).toBe(false)
    expect(result?.alerts).toEqual([tornado, winter])
  })

  it('reports an unavailable snapshot when the filtered query fails', async () => {
    const { client } = makeClient(() => Response.json({ message: 'unavailable' }, { status: 503 }))
    await expect(loadCanonicalActiveAlerts(client, now, { harmOnly: true })).resolves.toBeNull()
  })
})

describe('loadCanonicalAlertBySlug', () => {
  const observedAt = '2026-04-18T21:14:00Z'
  const tornado = alert({
    id: 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.abc',
    event: 'Tornado Warning',
    sent: observedAt,
    warningEventId: 'KLWX.TO.W.0023.2026',
  })

  function makeSlugClient(responder: (params: URLSearchParams) => Response) {
    const calls: URLSearchParams[] = []
    const fetch = jest.fn(async (input: RequestInfo | URL) => {
      const params = new URL(String(input)).searchParams
      calls.push(params)
      return responder(params)
    })
    const client = createClient<Database>('https://alerts-test.supabase.co', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { retry: false },
      global: { fetch },
    })
    return { client, calls }
  }

  it('resolves by indexed nws_id before falling back to the 500-row scan', async () => {
    const { client, calls } = makeSlugClient((params) => {
      if (params.has('nws_id')) return Response.json([{ display: tornado }])
      return Response.json([])
    })

    const found = await loadCanonicalAlertBySlug(client, 'urn%3Aoid%3A2.49.0.1.840.0.abc')

    expect(found).toEqual(tornado)
    expect(calls).toHaveLength(2)
    expect(calls[1].get('select')).toBe('display')
    expect(calls[1].get('nws_id')).toContain('https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.abc')
    expect(calls.some((p) => p.get('limit') === '500')).toBe(false)
  })

  it('scans only id and nws_id on fallback and fetches display for the single matched row', async () => {
    const { client, calls } = makeSlugClient((params) => {
      if (params.get('select') === 'id,nws_id') {
        return Response.json([{ id: 'KLWX.TO.W.0023.2026', nws_id: tornado.id }])
      }
      if (params.get('select') === 'display' && params.get('id') === 'eq.KLWX.TO.W.0023.2026') {
        return Response.json([{ display: tornado }])
      }
      return Response.json([])
    })

    const found = await loadCanonicalAlertBySlug(client, 'abc')

    expect(found).toEqual(tornado)
    expect(calls).toHaveLength(6)
    expect(calls[2].get('display')).toContain('additionalSegments')
    expect(calls[3].get('display')).toContain('https://api.weather.gov/alerts/abc')
    expect(calls[4].get('select')).toBe('id,nws_id')
    expect(calls[4].get('limit')).toBe('500')
    expect(calls[5].get('select')).toBe('display')
    expect(calls[5].get('id')).toBe('eq.KLWX.TO.W.0023.2026')
  })
})

