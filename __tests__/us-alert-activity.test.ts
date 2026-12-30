/** @jest-environment node */
import { activityStatus, aggregateActivity, family, INTERVAL, summarizeHistory } from '@/lib/warnings/activity'
import { matchingActivity, publishActivity } from '@/lib/warnings/activity-publication'
import { reconcilePublication } from '@/lib/bitwatch/reconcile-publication'
import { fetchActiveAlertsDetail, fetchNwsAlertSnapshot, mapNwsFeatureToDetail } from '@/lib/services/nws-alerts-service'
import sample from '../planning/research/warning-center/wis-snapshot-2026-12-26.json'

const now = Date.parse(sample.clock)
const [ca, or] = sample.replaySubset.features.map(mapNwsFeatureToDetail)
const tornado = { ...ca, id: 'rural', warningEventId: 'KOUN.TO.W.0001.2026', event: 'Tornado Warning', ugc: ['OKC001'] }
const sea = { ...ca, id: 'sea', warningEventId: 'KMTR.GL.W.0004.2026', event: 'Gale Warning', ugc: ['PZZ530'] }
const national = [ca, or, sea, tornado]
const original = global.fetch
afterEach(() => { global.fetch = original; jest.useRealTimers() })

it('ranks urgent events, deduplicates areas and keeps unverified records and marine zones separate', () => {
  const result = aggregateActivity([...national, { ...ca, warningEventId: 'provisional:ca' }])
  expect(result.counts).toEqual({warning:3, watch:0, advisory:0, other:0})
  expect(result.drivers.map(d => d.ids)).toEqual([[tornado.id], [ca.id,or.id]])
  expect(result.drivers[1].detail).toBe('Parts of CA, OR')
  expect(result.byFamily.Marine).toEqual({ events: 1, landZones: 0 })
  expect(result.unresolved).toBe(1)
  expect(aggregateActivity([sea]).drivers[0].label).toBe('Gale Warning')
  expect(family({ ...ca, event:'Flood Warning' })).not.toBe(family({ ...ca, event:'Flash Flood Warning' }))
  expect(aggregateActivity([{ ...ca, event:'Winter Storm Watch' }, { ...sea, event:'Marine Weather Statement' },
    { ...tornado, event:'Wind Advisory' }]).counts).toEqual({warning:0, watch:1, advisory:1, other:1})
})

it('verifies publication identity independent of ordering and fails closed on missing areas or late data', () => {
  const raw = publishActivity(national, sample.clock, sample.clock)
  const snapshot = matchingActivity(raw, sample.clock, [...national].reverse())
  expect(snapshot).not.toHaveProperty('members')
  expect(matchingActivity(raw, sample.clock, [or])).toBeUndefined()
  expect(activityStatus(snapshot, now)).toBe('current')
  expect(activityStatus(snapshot, now + 181_000)).toBe('delayed')
  expect(activityStatus(snapshot, now + 601_000)).toBe('unavailable')
  expect(activityStatus(matchingActivity(publishActivity(national, sample.clock, null),sample.clock,national), now)).toBe('unavailable')
  expect(publishActivity([{...ca, id:'revision'}],sample.clock,sample.clock).members).toEqual(
    publishActivity([ca],sample.clock,sample.clock).members)
})

it('requires contiguous verified windows and distinguishes real zeros, changes, returns and missing history', () => {
  const rows = Array.from({length:289}, (_,i) => ({
    bucket: new Date(now - (288 - i)*INTERVAL).toISOString(),
    warnings: i === 0 ? 0 : 2,
    members: (i === 0 ? {} : i < 287 ? { a:'a', b:'b' } : { a:'c', c:'d' }) as Record<string,string>,
  }))
  const h = summarizeHistory(rows,now)!
  expect(h.trace[0].value).toBe(0)
  expect(h.high?.value).toBe(2)
  expect(h.changes).toEqual({ first:1,dropped:1,changed:1 })
  expect(summarizeHistory(rows.slice(-6),now)?.halfHour).toBeNull()
  const gap = summarizeHistory(rows.filter((_, i) => i !== 280),now)!
  expect(gap.trace[280].value).toBeNull()
  expect(gap.high).toBeNull()
  expect(gap.hour).toBeNull()
  expect(gap.changes).toBeNull()
  expect(gap.halfHour).toBe(2)
  expect(summarizeHistory(rows,now + 11*60_000)).toBeNull()
  expect(summarizeHistory([],now)).toBeNull()
})

it('reads all national pages and keeps the oldest source time, including pages above 500 records', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const [one, two] = sample.replaySubset.features
  const next = 'https://api.weather.gov/alerts/active?cursor=more'
  const page = (features: unknown[], updated: string, url?: string) => Response.json({
    type:'FeatureCollection', updated, features, pagination:{next:url},
  })
  global.fetch = jest.fn().mockResolvedValueOnce(page(Array(501).fill(one),sample.clock,next))
    .mockResolvedValueOnce(page([two],sample.nwsUpdated))
  const onCollection = jest.fn()
  const result = await fetchActiveAlertsDetail({onCollection})
  expect(result.map(r=>r.id).sort()).toEqual([ca.id,or.id])
  expect(onCollection).toHaveBeenCalledWith(new Date(sample.nwsUpdated).toISOString())
  expect(result[0].onset).toBe(one.properties.onset)
  global.fetch = jest.fn().mockResolvedValueOnce(page([one],sample.clock,'https://example.com/next'))
  await expect(fetchActiveAlertsDetail({onCollection})).rejects.toThrow(/continuation/)
  expect(onCollection).toHaveBeenCalledTimes(1)
})

it('checks a quiet point using the oldest response age independently of the last change', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const point = { lat: 41, lon: -122 }
  const onCollection = jest.fn()
  const page = (age: number, next?: string) => Response.json({
    type: 'FeatureCollection', updated: new Date(now - 3_600_000).toISOString(), features: [], pagination: { next },
  }, { headers: { Age: String(age) } })
  const next = 'https://api.weather.gov/alerts/active?cursor=second&point=41,-122'
  global.fetch = jest.fn().mockResolvedValueOnce(page(0, next)).mockResolvedValueOnce(page(25))
  await expect(fetchActiveAlertsDetail({ point, onCollection })).resolves.toEqual([])
  expect(onCollection).toHaveBeenCalledWith(new Date(now - 25_000).toISOString())
  global.fetch = jest.fn().mockResolvedValueOnce(page(181, next)).mockResolvedValueOnce(page(0))
  await expect(fetchActiveAlertsDetail({ point, onCollection })).rejects.toThrow(/Unverified point/)
  expect(onCollection).toHaveBeenCalledTimes(1)
})

it('uses the response date without Age and keeps the stricter national watermark', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const updated = new Date(now - 3_600_000).toISOString()
  const date = new Date(now - 5_000).toUTCString()
  global.fetch = jest.fn(async () => Response.json({ type: 'FeatureCollection', updated, features: [] }, { headers: { date } }))
  const onCollection = jest.fn()
  await fetchActiveAlertsDetail({ point: { lat: 41, lon: -122 }, onCollection })
  expect(onCollection).toHaveBeenLastCalledWith(new Date(date).toISOString())
  await fetchActiveAlertsDetail({ onCollection })
  expect(onCollection).toHaveBeenLastCalledWith(updated)
})

it.each([undefined, new Date(now - 181_000).toISOString()])('rejects empty point results with unverified source time %s', async updated => {
  jest.useFakeTimers().setSystemTime(now)
  global.fetch = jest.fn().mockResolvedValue(Response.json({ type:'FeatureCollection', updated, features:[] }))
  const onCollection = jest.fn()
  await expect(fetchActiveAlertsDetail({ point:{lat:41,lon:-122}, onCollection })).rejects.toThrow(/Unverified point/)
  expect(onCollection).not.toHaveBeenCalled()
})

it('fails a conflicting revision before publication', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const [row] = sample.replaySubset.features
  global.fetch = jest.fn().mockResolvedValue(Response.json({
    type:'FeatureCollection', updated:sample.clock, features:[row, {...row,properties:{...row.properties,areaDesc:'Changed'}}],
  }))
  const onCollection = jest.fn()
  await expect(fetchActiveAlertsDetail({onCollection})).rejects.toThrow(/Conflicting/)
  expect(onCollection).not.toHaveBeenCalled()
})

it('rejects a continuation that would narrow national coverage', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const onCollection = jest.fn()
  global.fetch = jest.fn().mockResolvedValue(Response.json({
    type:'FeatureCollection', updated:sample.clock, features:sample.replaySubset.features,
    pagination:{ next:'https://api.weather.gov/alerts/active?area=CA&cursor=more' },
  }))
  await expect(fetchActiveAlertsDetail({onCollection})).rejects.toThrow(/scope/)
  expect(onCollection).not.toHaveBeenCalled()
})

it.each([
  'status=actual', 'cursor=more', 'point=41,-122&point=42,-122', 'point=42,-122',
  'point=41,-122&status=test', 'point=41,-122&status=actual&status=test',
])('rejects a continuation that changes or drops point scope (%s)', async query => {
  jest.useFakeTimers().setSystemTime(now)
  const onCollection = jest.fn()
  global.fetch = jest.fn().mockResolvedValueOnce(Response.json({
    type: 'FeatureCollection', updated: sample.clock, features: [],
    pagination: { next: 'https://api.weather.gov/alerts/active?' + query },
  }))
  await expect(fetchActiveAlertsDetail({ point: { lat: 41, lon: -122 }, onCollection })).rejects.toThrow(/scope/)
  expect(global.fetch).toHaveBeenCalledTimes(1)
  expect(onCollection).not.toHaveBeenCalled()
})

it('withholds certification if several active VTEC events share a CAP message', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const [row] = sample.replaySubset.features
  const parameters = { VTEC: ['0001', '0002'].map(id => '/O.NEW.KFWD.FL.W.' + id + '.261226T0000Z-261228T0000Z/') }
  global.fetch = jest.fn().mockResolvedValue(Response.json({
    type: 'FeatureCollection', updated: sample.clock,
    features: [{ ...row, properties: { ...row.properties, event: 'Flood Warning', parameters } }],
  }))
  const onCollection = jest.fn()
  expect(await fetchActiveAlertsDetail({ onCollection })).toHaveLength(1)
  expect(onCollection).toHaveBeenCalledWith(null)
})

it('keeps the oldest national clock and records page timing separately from the public activity', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const updated = new Date(now - 20_000).toISOString()
  const date = new Date(now - 181_000).toUTCString()
  global.fetch = jest.fn(async () => Response.json({ type: 'FeatureCollection', updated, features: [] }, {
    headers: { Date: date, Age: '1' },
  }))
  const onTiming = jest.fn()
  const onCollection = jest.fn()
  await fetchActiveAlertsDetail({ onTiming, onCollection })
  const httpDate = new Date(date).toISOString()
  expect(onCollection).toHaveBeenCalledWith(httpDate)
  expect(onTiming).toHaveBeenCalledWith({ updatedAt: updated, httpDate, ageSeconds: 1, fetchedAt: new Date(now).toISOString() })
  const raw = { ...publishActivity(national, sample.clock, httpDate), timing: [onTiming.mock.calls[0][0]],
    reconciliation: { missing: 1 } }
  const publicData = matchingActivity(raw, sample.clock, national)
  expect(publicData).toBeDefined()
  expect(publicData).not.toHaveProperty('timing')
  expect(publicData).not.toHaveProperty('reconciliation')
})

it('checks the warning in a mixed product without letting unrelated identity issues disable coverage', async () => {
  jest.useFakeTimers().setSystemTime(now)
  const [row] = sample.replaySubset.features
  const mixed = { ...row.properties, event: 'Tornado Warning', parameters: { VTEC: [
    '/O.CAN.KMFR.TO.A.0002.000000T0000Z-261227T0600Z/',
    '/O.NEW.KMFR.TO.W.0003.261226T0100Z-261227T0600Z/',
  ] } }
  const other = { ...row.properties, id: 'statement', event: 'Special Weather Statement', parameters: {}, description: '' }
  const read = async (properties: unknown[]) => {
    global.fetch = jest.fn().mockResolvedValue(Response.json({
      type: 'FeatureCollection', features: properties.map(properties => ({ properties })),
    }, { headers: { Date: new Date(now).toUTCString() } }))
    return fetchNwsAlertSnapshot('https://api.weather.gov/alerts')
  }
  const snapshot = await read([mixed, other])
  expect(snapshot.issues).toHaveLength(2)
  const warning = snapshot.alerts.find(a => a.vtecAction === 'NEW')!
  expect(reconcilePublication([warning], snapshot, [], now)).toEqual({
    available: true, missing: 0, outdated: 0, cancelled: 0,
  })
  expect(reconcilePublication([], snapshot, [], now)).toMatchObject({ available: true, missing: 1 })
  const conflict = await read([mixed, { ...mixed, headline: 'conflict' }])
  expect(reconcilePublication([warning], conflict, [], now).available).toBe(false)
  expect(reconcilePublication([], await read([{}]), [], now).available).toBe(false)
})

it.each([undefined, 'invalid'])('never dates an unverified comparison page from the request time (Age=%s)', async age => {
  jest.useFakeTimers().setSystemTime(now)
  const url = 'https://api.weather.gov/alerts?status=actual'
  const next = url + '&cursor=second'
  global.fetch = jest.fn()
    .mockResolvedValueOnce(Response.json({ type: 'FeatureCollection', features: [], pagination: { next } },
      { headers: age ? { Age: age } : {} }))
    .mockResolvedValueOnce(Response.json({ type: 'FeatureCollection', features: [] },
      { headers: { Date: new Date(now).toUTCString() } }))
  const snapshot = await fetchNwsAlertSnapshot(url)
  expect(snapshot.pages).toBe(2)
  expect(snapshot.generatedAt).toBeUndefined()
})
