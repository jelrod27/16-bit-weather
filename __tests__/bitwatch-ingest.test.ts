/**
 * @jest-environment node
 */

import { GET } from '@/app/api/weather/alerts/route'
import { NextRequest } from 'next/server'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { reconcilePublication } from '@/lib/bitwatch/reconcile-publication'
import { activityStatus, type ActivitySnapshot } from '@/lib/warnings/activity'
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
  fetchNwsAlertSnapshot,
} from '@/lib/services/nws-alerts-service'
import type { Database } from '@/lib/supabase/types'

jest.mock('@/lib/supabase/service-role-client', () => ({ createServiceRoleSupabaseClient: jest.fn() }))
jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn(async () => ({ allowed: true, headers: {} })),
}))
jest.mock('@/lib/services/nws-alerts-service', () => ({
  ...jest.requireActual('@/lib/services/nws-alerts-service'),
  fetchNwsAlertPages: jest.fn(),
  fetchNwsAlertSnapshot: jest.fn(),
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
    jest.mocked(fetchNwsAlertSnapshot).mockReset().mockImplementation(async url => ({
      generatedAt: new Date(Date.parse(new URL(url).searchParams.get('start')!) + 1_800_000).toISOString(),
      alerts: [], received: 0, rejected: 0, pages: 1, truncated: false, issues: [],
    }))
    jest.mocked(fetchNwsAlertPages).mockReset().mockResolvedValue([tornado])
    jest.mocked(fetchActiveAlertsDetail).mockReset().mockResolvedValue([tornado])
  })

  it('withholds verification when the Dec 28 flood addition masks a blizzard cancellation', async () => {
    // Synthetic identities, actual incident times. Equal totals do not establish membership.
    const time = '2026-12-28T16:59:00Z'
    const row = (id: string, event: string, sent: string, warningEventId: string) => alert({
      id, event, sent: '2026-12-28T' + sent + ':00Z', warningEventId, ugc: ['NYC001'],
      expires: '2026-12-28T18:00:00Z', ends: '', vtecRaw: [],
    })
    const first = row('first', 'Flood Warning', '16:32', 'KXYZ.FL.W.0001.2026')
    const second = row('second', 'Flood Warning', '16:50', 'KXYZ.FL.W.0002.2026')
    const snow = row('snow', 'Blizzard Warning', '16:00', 'KXYZ.BZ.W.0003.2026')
    const cancel = { ...snow, id: 'cancel', sent: '2026-12-28T16:48:00Z', messageType: 'Cancel', vtecAction: 'CAN' }
    const update = { ...first, id: 'extension', sent: '2026-12-28T16:33:00Z', vtecAction: 'EXT' }
    jest.mocked(fetchNwsAlertPages).mockResolvedValue([])
    jest.mocked(fetchNwsAlertSnapshot).mockResolvedValue({
      generatedAt: time, alerts: [cancel, second, update, first], received: 4, rejected: 0, pages: 1, truncated: false, issues: [],
    })
    async function ingest(rows: NWSAlertDetail[]) {
      jest.mocked(fetchActiveAlertsDetail).mockImplementation(async options => {
        options?.onCollection?.('2026-12-28T16:58:11Z')
        return rows
      })
      const db = createSupabase({ watermark_sent: null, last_success_at: null, lease_until: null })
      expect((await runBitwatchIngest(db as never, Date.parse(time))).ok).toBe(true)
      expect(db.upserts.some(call => call.table === 'bitwatch_source_messages')).toBe(false)
      return db.upserts.find(call => call.table === 'bitwatch_ingest_state')?.rows[0]
    }
    expect(await ingest([first, snow])).toMatchObject({ activity: {
      complete: false, counts: { warning: 2 }, reconciliation: { missing: 1, outdated: 1, cancelled: 1 },
    } })
    expect(await ingest([update, second])).toMatchObject({ activity: { complete: true, counts: { warning: 2 } } })
    jest.mocked(fetchNwsAlertSnapshot).mockRejectedValueOnce(new Error('offline'))
    expect(await ingest([update, second])).toMatchObject({ activity: { complete: false } })
  })

  it('compares cancellations per area and refuses stale or incomplete comparison evidence', () => {
    const generatedAt = '2026-04-18T21:15:00Z'
    const now = Date.parse(generatedAt)
    const east = { ...tornado, warningEventId: 'KLWX.TO.W.0023.2026', ugc: ['VAC001'] }
    const west = { ...east, id: 'west', ugc: ['VAC003'] }
    const cancel = { ...east, id: 'cancel', sent: generatedAt, messageType: 'Cancel', vtecAction: 'CAN' }
    const recent = { alerts: [cancel, east, west], received: 3, rejected: 0, pages: 1, truncated: false, issues: [], generatedAt }
    expect(reconcilePublication([west], recent, [], now)).toEqual({ available: true, missing: 0, outdated: 0, cancelled: 0 })
    expect(reconcilePublication([east], recent, [], now)).toMatchObject({ missing: 1, cancelled: 1 })
    expect(reconcilePublication([west], recent, [], now + 181_000).available).toBe(false)
    expect(reconcilePublication([west], { ...recent, truncated: true }, [], now).available).toBe(false)
    expect(reconcilePublication([west], { ...recent, alerts: [] }, [east], now).missing).toBe(1)
  })

  it.each(['recent', 'harm'])('matches January zero-start cancellations to December warnings in %s revisions', feed => {
    const generatedAt = '2027-01-01T00:15:00Z'
    const now = Date.parse(generatedAt)
    const opened = alert({
      id: 'december', event: 'Tornado Warning', sent: '2026-12-31T23:50:00Z',
      warningEventId: 'KLWX.TO.W.0099.2026', expires: '2027-01-01T00:30:00Z', ends: '',
      vtecRaw: ['/O.NEW.KLWX.TO.W.0099.261231T2350Z-270101T0030Z/'],
    })
    const cancel = { ...opened, id: 'cancel', sent: '2027-01-01T00:10:00Z', messageType: 'Cancel',
      warningEventId: 'KLWX.TO.W.0099.2027', vtecAction: 'CAN',
      vtecRaw: ['/O.CAN.KLWX.TO.W.0099.000000T0000Z-270101T0030Z/'] }
    const next = { ...opened, id: 'january', sent: '2027-01-01T00:12:00Z', warningEventId: 'KLWX.TO.W.0099.2027',
      vtecRaw: ['/O.NEW.KLWX.TO.W.0099.270101T0012Z-270101T0030Z/'] }
    const compare = (rows: NWSAlertDetail[], revisions: NWSAlertDetail[]) => reconcilePublication(rows, {
      alerts: feed === 'recent' ? revisions : [], received: revisions.length, rejected: 0, pages: 1,
      truncated: false, issues: [], generatedAt,
    }, feed === 'harm' ? revisions : [], now)
    expect(compare([], [cancel, opened])).toEqual({ available: true, missing: 0, outdated: 0, cancelled: 0 })
    expect(compare([opened], [cancel])).toMatchObject({ available: true, cancelled: 1 })
    const continued = { ...opened, vtecAction: 'CON', vtecRaw: ['/O.CON.KLWX.TO.W.0099.000000T0000Z-270101T0030Z/'] }
    expect(compare([continued], [cancel])).toMatchObject({ cancelled: 1 })
    const januaryContinuation = { ...continued, id: 'continued', sent: '2027-01-01T00:01:00Z',
      warningEventId: cancel.warningEventId }
    expect(compare([januaryContinuation], [januaryContinuation, opened]))
      .toEqual({ available: true, missing: 0, outdated: 0, cancelled: 0 })
    expect(compare([januaryContinuation], [cancel, januaryContinuation, opened]))
      .toMatchObject({ cancelled: 1, missing: 0 })
    const zoned = { ...opened, ugc: ['VAC001', 'VAC003'] }
    expect(compare([zoned], [cancel, zoned])).toMatchObject({ cancelled: 1, missing: 0 })
    expect(compare([], [cancel, zoned])).toMatchObject({ cancelled: 0, missing: 0 })
    const lateCancel = { ...cancel, sent: '2027-01-01T00:14:00Z', referenceIds: [opened.id] }
    expect(compare([next], [next, lateCancel, opened])).toEqual({ available: true, missing: 0, outdated: 0, cancelled: 0 })
    expect(compare([next], [next, cancel, opened])).toEqual({ available: true, missing: 0, outdated: 0, cancelled: 0 })
    expect(compare([opened], [next, opened])).toMatchObject({ missing: 1, outdated: 0 })
  })

  it('expires the publication when the comparison reaches 181 seconds before capture', async () => {
    const now = Date.parse('2026-12-29T21:10:43Z')
    const comparison = new Date(now - 175_000).toISOString()
    jest.mocked(fetchNwsAlertPages).mockResolvedValue([])
    jest.mocked(fetchNwsAlertSnapshot).mockResolvedValue({
      generatedAt: comparison, alerts: [], received: 0, rejected: 0, pages: 1, truncated: false, issues: [],
    })
    jest.mocked(fetchActiveAlertsDetail).mockImplementation(async options => {
      options?.onCollection?.(new Date(now).toISOString())
      return []
    })
    const db = createSupabase({ watermark_sent: null, last_success_at: null, lease_until: null })
    await runBitwatchIngest(db as never, now)
    const state = db.upserts.find(call => call.table === 'bitwatch_ingest_state')?.rows[0]
    expect(state).toMatchObject({ activity: { complete: true, sourceAt: comparison } })
    const { activity } = state as { activity: ActivitySnapshot }
    expect(activityStatus(activity, now + 5_000)).toBe('current')
    expect(activityStatus(activity, now + 6_000)).toBe('delayed')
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

  it.each([180, 181])('checks national source age separately from ingest at %i seconds', async seconds => {
    const source = new Date(now - seconds * 1000).toISOString()
    const { client } = makeClient(() => Response.json([{ display: tornado, updated_at: observedAt }]),
      publishActivity([tornado], observedAt, source))
    expect(await loadCanonicalActiveAlerts(client, now)).toMatchObject({
      alerts: [tornado], freshness: seconds === 180 ? 'fresh' : 'delayed',
    })
  })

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

