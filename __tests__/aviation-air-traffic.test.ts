/** @jest-environment node */
import { NextRequest } from 'next/server'
import { GET as getTiming } from '@/app/api/aviation/aircraft/timing/route'
import { GET as getFiled } from '@/app/api/aviation/aircraft/filed-route/route'
import { GET as getAlerts } from '@/app/api/aviation/alerts/route'
import { routePlot } from '@/lib/aviation/live-map-geojson'
import { activeAreas, currentAdvisories, tickerSample } from '@/lib/aviation/weather-areas'
import { mayShowFiling, mayShowSchedule } from '@/lib/aviation/aircraft-privacy'
import { getAircraftByCallsign } from '@/lib/aviation/aircraft-providers'
import { resolveNasrRoute } from '@/lib/aviation/nasr'
import { lookupFlight, resolveAirport } from '@/lib/services/flight-lookup-service'

jest.mock('@/lib/services/flight-lookup-service', () => {
  const service = jest.requireActual<{ resolveAirport: typeof resolveAirport }>('@/lib/services/flight-lookup-service')
  return { ...service, resolveAirport: jest.fn(service.resolveAirport) }
})

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}))
jest.mock('@/lib/aviation/aircraft-privacy', () => ({ mayShowFiling: jest.fn(), mayShowSchedule: jest.fn() }))
jest.mock('@/lib/error-utils', () => ({ captureError: jest.fn(), logRouteError: jest.fn() }))

const originalOagKey = process.env.OAG_API_KEY
const originalScheduleKey = process.env.AVIATIONSTACK_API_KEY
const originalKey = process.env.FREEFLIGHTMAP_API_KEY
const current = {
  departure: 'KLAX', destination: 'KDEN', basis: 'filed', route: 'KLAX..LAS..KDEN',
  departed: new Date(Date.now() - 3600000).toISOString(),
  estimatedArrival: new Date(Date.now() + 3600000).toISOString(),
}
const endpoints = { origin: { lat: 34, lon: -118 }, destination: { lat: 40, lon: -105 } }
const filed = (callsign = 'UAL2096') => getFiled(new NextRequest(
  'http://localhost/api/aviation/aircraft/filed-route?registration=N17401&callsign=' + callsign))

beforeEach(() => {
  delete process.env.OAG_API_KEY
  delete process.env.AVIATIONSTACK_API_KEY
  process.env.FREEFLIGHTMAP_API_KEY = 'test-key'
  jest.mocked(mayShowFiling).mockResolvedValue(true)
})
afterEach(() => {
  jest.restoreAllMocks()
  if (originalOagKey == null) delete process.env.OAG_API_KEY
  else process.env.OAG_API_KEY = originalOagKey
  if (originalScheduleKey == null) delete process.env.AVIATIONSTACK_API_KEY
  else process.env.AVIATIONSTACK_API_KEY = originalScheduleKey
  if (originalKey == null) delete process.env.FREEFLIGHTMAP_API_KEY
  else process.env.FREEFLIGHTMAP_API_KEY = originalKey
})

it('shares a callsign lookup and falls back to adsb.fi when the primary feed is throttled', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  const upstream = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ ac: [
      { hex: 'a55ef3', flight: 'UAL2644 ', r: 'N445UA', lat: 36, lon: -112 },
    ] }))
  const [selection, filing] = await Promise.all([getAircraftByCallsign('ual2644'), getAircraftByCallsign('UAL2644')])
  expect(selection).toEqual(filing)
  expect(filing).toMatchObject({
    source: 'adsb.fi', degraded: true, aircraft: [{ callsign: 'UAL2644', registration: 'N445UA' }],
  })
  expect(upstream).toHaveBeenCalledTimes(2)
  expect(String(upstream.mock.calls[1][0])).toBe('https://opendata.adsb.fi/api/v2/callsign/UAL2644')
})

it.each([
  ['TST41', false, { hex: 'a11111' }],
  ['TST42', true, { lat: 36, lon: -112, r: 'N101' }],
] as const)('withholds %s if a matching raw row cannot be checked after normalization', async (callsign, fallback, row) => {
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  const upstream = jest.spyOn(global, 'fetch')
  if (fallback) upstream.mockResolvedValueOnce(new Response(null, { status: 429 }))
  upstream.mockResolvedValueOnce(Response.json({ ac: [
    { hex: 'a22222', flight: callsign, r: 'N102', lat: 36, lon: -112 },
    { ...row, flight: callsign.toLowerCase() + ' ' },
  ] }))
  expect((await getAircraftByCallsign(callsign)).aircraft).toEqual([])
  expect(upstream).toHaveBeenCalledTimes(fallback ? 2 : 1)
})

it('uses a single server-side FreeFlightMap request and real FAA coordinates for repeated selections', async () => {
  const upstream = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ callsign: 'UAL2096', current }))
  const result = await filed()
  expect(result.status).toBe(200)
  expect((await filed()).status).toBe(200)
  expect(upstream).toHaveBeenCalledTimes(1)
  expect(upstream).toHaveBeenCalledWith('https://api.freeflightmap.com/v1/routes/UAL2096', expect.objectContaining({
    headers: expect.objectContaining({ 'X-API-Key': 'test-key' }),
  }))
  const data = await result.json()
  expect(JSON.stringify(data)).not.toContain('test-key')
  expect(data).toMatchObject({ origin: 'KLAX', destination: 'KDEN', text: current.route,
    originAirport: { icao: 'KLAX' }, destinationAirport: { icao: 'KDEN' }, unresolved: [] })
  const plot = routePlot(endpoints, data.fixes)
  expect(plot.coordinates).toEqual([[-118, 34], [-115.1598, 36.0797], [-105, 40]])
  expect(plot.data.features[0].properties.kind).toBe('filed')
  expect(routePlot(endpoints).data.features[0].properties.kind).toBe('estimated')
  expect(routePlot().data.features).toEqual([])
})

const timing = (callsign: string) => getTiming(new NextRequest(
  'http://localhost/api/aviation/aircraft/timing?callsign=' + callsign))

it('uses the current public leg only, shares the filing cache and rechecks privacy on timing requests', async () => {
  const callsign = 'UAL812'
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ callsign, current }))
  const response = await timing('ual812')
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(await response.json()).toEqual({
    origin: 'KLAX', destination: 'KDEN', departed: current.departed,
    departureTimeZone: 'America/Los_Angeles', arrivalTimeZone: 'America/Denver',
    estimatedArrival: current.estimatedArrival, fetchedAt: expect.any(String),
    originAirport: expect.objectContaining({ icao: 'KLAX', lat: expect.any(Number) }),
    destinationAirport: expect.objectContaining({ icao: 'KDEN', lon: expect.any(Number) }),
  })
  const selected = await (await timing(callsign + '&filed=1')).json()
  expect(selected.filed).toEqual(await (await filed(callsign)).json())
  expect(selected.filed.fixes).toEqual([expect.objectContaining({ name: 'LAS' })])
  jest.mocked(mayShowFiling).mockResolvedValueOnce(false)
  expect(await (await timing(callsign + '&filed=1')).json()).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('keeps current flight times when no route text was filed', async () => {
  const callsign = 'UAL982'
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ callsign, current: { ...current, route: null } }))
  const data = await (await timing(callsign + '&filed=1')).json()
  expect(data.departed).toBe(current.departed)
  expect(data.filed).toBeUndefined()
})

it('returns an independently matched airline schedule only for a public active leg', async () => {
  process.env.AVIATIONSTACK_API_KEY = 'test-schedule'
  const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T20:00Z'))
  const fetcher = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ callsign: 'UAL565', current: {
      ...current, departed: '2026-12-31T19:15:00Z', estimatedArrival: '2026-12-31T21:30:00Z',
    } }))
    .mockResolvedValueOnce(Response.json({ data: [{
      flight_status: 'active', flight: { icao: 'UAL565' },
      departure: { icao: 'KLAX', scheduled: '2026-12-31T11:00:00-08:00' },
      arrival: { icao: 'KDEN', scheduled: '2026-12-31T14:25:00-07:00' },
    }] }))
  const automatic = await (await timing('UAL565')).json()
  expect(automatic.canCheckSchedule).toBe(true)
  expect(automatic.schedule).toBeUndefined()
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(await (await timing('UAL565&schedule=1')).json()).toMatchObject({
    schedule: { provider: 'aviationstack', departure: '2026-12-31T19:00:00.000Z', arrival: '2026-12-31T21:25:00.000Z' },
  })
  jest.mocked(mayShowFiling).mockResolvedValueOnce(false)
  expect(await (await timing('UAL565&schedule=1')).json()).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(2)
  now.mockRestore()
})

it('shares an OAG schedule across map and flight search without sharing privacy decisions', async () => {
  process.env.OAG_API_KEY = 'test-oag'
  process.env.AVIATIONSTACK_API_KEY = 'test-stack'
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T20:00Z'))
  const fetcher = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ callsign: 'UAL721', current: {
      ...current, departed: '2026-12-31T19:15:00Z', estimatedArrival: '2026-12-31T21:30:00Z',
    } }))
    .mockResolvedValueOnce(Response.json({ data: [{
      carrier: { icao: 'UAL' }, flightNumber: 721, flightType: 'Scheduled',
      departure: { airport: { icao: 'KLAX' }, date: { utc: '2026-12-31' }, time: { utc: '19:00' } },
      arrival: { airport: { icao: 'KDEN' }, date: { utc: '2026-12-31' }, time: { utc: '21:25' } },
    }] }))
  const panel = await (await timing('UAL721&schedule=1')).json()
  expect(panel.schedule).toEqual({
    provider: 'oag', departure: '2026-12-31T19:00:00.000Z', arrival: '2026-12-31T21:25:00.000Z',
  })
  jest.mocked(mayShowSchedule).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
  expect(await lookupFlight('UA721')).toMatchObject({ ok: true, result: { schedule: panel.schedule } })
  expect(await lookupFlight('UA721')).toMatchObject({ ok: false })
  jest.mocked(mayShowFiling).mockResolvedValueOnce(false)
  expect(await (await timing('UAL721&schedule=1')).json()).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('resolves an international airport zone without a matching FAA entry', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({
    callsign: 'UAL817', current: { ...current, departure: 'EGLL', destination: 'ZZZZ' },
  }))
  expect(await (await timing('UAL817')).json()).toMatchObject({
    originAirport: null, departureTimeZone: 'Europe/London', arrivalTimeZone: null,
  })
})

it('does not change FAA AAA to the Tahiti IATA zone if the airport index fails', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({
    callsign: 'UAL818', current: { ...current, departure: 'AAA', destination: 'EGLL' },
  }))
  expect(await (await timing('UAL818')).json()).toMatchObject({
    originAirport: { icao: 'KAAA' }, departureTimeZone: 'America/Chicago',
  })
  jest.mocked(resolveAirport)
    .mockRejectedValueOnce(new Error('Index unavailable'))
    .mockRejectedValueOnce(new Error('Index unavailable'))
  expect(await (await timing('UAL818')).json()).toMatchObject({
    originAirport: null, departureTimeZone: null, arrivalTimeZone: 'Europe/London',
  })
})

it('keeps a valid departure without route text or ETA and ignores past and future legs', async () => {
  const fetcher = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ callsign: 'UAL814', current: { ...current, route: null, estimatedArrival: null } }))
    .mockResolvedValueOnce(Response.json({ callsign: 'UAL815', latest: current, upcoming: [current] }))
  expect((await timing('../ABC')).status).toBe(400)
  expect(await (await timing('UAL814')).json()).toMatchObject({ departed: current.departed, estimatedArrival: null })
  expect(await (await timing('UAL815')).json()).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('rejects invalid, unconfigured and withheld lookups, including cache hits', async () => {
  const upstream = jest.spyOn(global, 'fetch')
  expect((await filed('../UAL')).status).toBe(400)
  expect((await filed('TOOLONG123')).status).toBe(400)
  delete process.env.FREEFLIGHTMAP_API_KEY
  expect((await filed()).status).toBe(503)
  process.env.FREEFLIGHTMAP_API_KEY = 'test-key'
  jest.mocked(mayShowFiling).mockResolvedValueOnce(false)
  expect((await filed()).status).toBe(404)
  // The legacy registration parameter must never reach the privacy gate.
  expect(mayShowFiling).toHaveBeenLastCalledWith('UAL2096')
  expect(upstream).not.toHaveBeenCalled()
})

it.each([
  ['FL1', null], ['FL2', { ...current, basis: 'recorded' }],
  ['FL3', { ...current, departed: current.estimatedArrival }],
  ['FL4', { ...current, estimatedArrival: current.departed }],
  ['FL5', { ...current, route: null }], ['FL6', { ...current, departed: '2020-01-01T00:00:00Z' }],
  ['FL7', current],
] as const)('never substitutes past, typical, future or unmatched plans for %s', async (callsign, plan) => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({
    callsign: callsign === 'FL7' ? 'OTH123' : callsign, current: plan, latest: current, usual: [current], upcoming: [current],
  }))
  expect((await filed(callsign)).status).toBe(404)
})

it('reports throttling without falling back to paid calls or exposing the upstream body', async () => {
  const upstream = jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('private', { status: 429 }))
  const result = await filed('UAL100')
  expect(result.status).toBe(429)
  expect(await result.text()).not.toContain('private')
  expect(upstream).toHaveBeenCalledTimes(1)
})

it('resolves direct fixes and expands a uniquely matched airway in both directions', async () => {
  const forward = await resolveNasrRoute('KLAX', 'KDEN', 'KLAX..HEC.J60.HVE..KDEN')
  const reverse = await resolveNasrRoute('KDEN', 'KLAX', 'KDEN DCT HVE J60 HEC DCT KLAX')
  expect(forward.fixes.map(fix => fix?.name)).toEqual(['HEC', 'BLD', 'BCE', 'HVE'])
  expect(reverse.fixes).toEqual([...forward.fixes].reverse())
  expect((await resolveNasrRoute('KLAX', 'KDEN', 'KLAX..KDEN')).fixes).toEqual([])
})

it('recognizes destination time suffixes without discarding unknown route segments', async () => {
  const route = await resolveNasrRoute('KSFO', 'KORD', 'KSFO.TRUKN2.TIPRE.Q126.BRAFF..LEFAM..IRK.BENKY6.KORD/0341')
  expect(route.unresolved).toEqual(['TRUKN2', 'BENKY6'])
  expect(route.fixes.filter(Boolean)).toHaveLength(13)
  const direct = await resolveNasrRoute('KSFO', 'KORD', 'KSFO..IRK..ORD/0341')
  expect(direct.unresolved).toEqual([])
  expect(direct.fixes.map(fix => fix?.name)).toEqual(['IRK'])
  expect((await resolveNasrRoute('KSFO', 'KORD', 'KSFO..ZZZZZ/0341')).unresolved).toEqual(['ZZZZZ/0341'])
})

it('breaks geometry at unknown fixes, procedures and airways with unmatched endpoints', async () => {
  const route = await resolveNasrRoute('KLAX', 'KDEN', 'KLAX.EXAMP1.LAS..DAG..ZZZZZ..HEC.J60.DEN..KDEN')
  expect(route.unresolved).toEqual(['EXAMP1', 'ZZZZZ', 'J60'])
  const plot = routePlot(endpoints, route.fixes)
  expect(plot.fixCount).toBe(4)
  expect(plot.data.features.filter(f => f.geometry.type === 'LineString').map(f => f.geometry.coordinates))
    .toEqual([[[-115.1598, 36.0797], [-116.57817, 34.96246]], [[-104.66074, 39.81251], [-105, 40]]])
})

it('uses the short side of the dateline for route bounds', () => {
  expect(routePlot(null, [
    { lat: 38, lon: 179, name: 'A' }, { lat: 39, lon: -179, name: 'B' },
  ]).coordinates).toEqual([[179, 38], [181, 39]])
})

it('maps every valid area from both feeds, separately from the capped ticker, and hides expired areas', async () => {
  const now = Date.now()
  const coords = [{ lat: 39, lon: -104 }, { lat: 40, lon: -102 }, { lat: 39, lon: -101 }]
  const sigmets = Array.from({ length: 12 }, (_, index) => ({
    hazard: 'TURB', icaoId: 'KKCI', seriesId: String(index), coords,
    validTimeFrom: now / 1000 - 600, validTimeTo: now / 1000 + 600,
  }))
  jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json([...sigmets, { ...sigmets[0], coords: [] }]))
    .mockResolvedValueOnce(Response.json([{
      hazard: 'ICE', severity: 'MOD', geometryType: 'AREA', forecastHour: 0, coords,
      validTime: new Date(now - 60000).toISOString(), expireTime: now / 1000 + 3600,
    }]))
  const { alerts, weather } = await (await getAlerts(new NextRequest(
    'http://localhost/api/aviation/alerts?map=1'))).json()
  expect(alerts).toHaveLength(14)
  expect(tickerSample(alerts)).toHaveLength(11)
  expect(alerts[0].geometry).toBeUndefined()
  expect(weather.complete).toBe(false)
  expect(activeAreas(weather, now).areas).toHaveLength(13)
  expect(weather.areas[0].geometry.coordinates[0]).toEqual([[-104, 39], [-102, 40], [-101, 39], [-104, 39]])
  expect(activeAreas(weather, now + 700000).areas).toHaveLength(1)
})

it('advances the map and terminal together across validity and freshness boundaries', () => {
  const now = Date.parse('2026-12-31T03:00:00Z')
  const alert = {
    id: 'test', type: 'SIGMET', severity: 'severe', hazard: 'Turbulence', region: 'KKCI', text: '',
    validFrom: '2026-12-31 03:01Z', validTo: '2026-12-31 03:05Z',
  } as const
  const weather = {
    complete: true,
    areas: [{ type: 'Feature' as const, properties: alert, geometry: { type: 'Polygon' as const, coordinates: [] } }],
  }
  const read = (minutes: number) => currentAdvisories([alert], weather, now, now + minutes * 60_000)
  expect(read(0)).toMatchObject({ alerts: [], weather: { areas: [] }, coverage: 'Incomplete coverage' })
  expect(read(1)).toEqual({ alerts: [alert], weather, coverage: null })
  expect(read(5)).toMatchObject({ alerts: [], weather: { areas: [] }, coverage: 'Incomplete coverage' })
  expect(read(11)).toEqual({ alerts: [], weather: null, coverage: 'Stale data hidden' })
  expect(currentAdvisories([alert], weather, null, now).coverage).toBe('Advisories unavailable')
  expect(currentAdvisories([], { areas: [], complete: true }, now, now).coverage).toBeNull()
})
