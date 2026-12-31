/** @jest-environment node */

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn(),
}))
jest.mock('@/lib/services/nws-alerts-service', () => ({
  ...jest.requireActual('@/lib/services/nws-alerts-service'),
  fetchActiveAlertsDetail: jest.fn(),
  fetchHarmWarningAlerts: jest.fn(),
}))
jest.mock('@/lib/supabase/service-role-client', () => ({
  createServiceRoleSupabaseClient: jest.fn(() => null),
}))
jest.mock('@/lib/bitwatch/ingest', () => ({
  loadCanonicalActiveAlerts: jest.fn(),
}))
jest.mock('@/lib/error-utils', () => ({
  isExpectedUpstreamHttpError: jest.fn(() => false),
  logRouteError: jest.fn(),
}))

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/weather/alerts/route'
import { GET as historyGET } from '@/app/api/weather/alerts/history/route'
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client'
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter'
import {
  fetchActiveAlertsDetail,
  fetchHarmWarningAlerts,
  NwsPointOutOfBoundsError,
} from '@/lib/services/nws-alerts-service'
import { loadCanonicalActiveAlerts } from '@/lib/bitwatch/ingest'
import { parseNwsHazardParameters } from '@/lib/warnings/nws-parameters'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

const mockRateLimit = jest.mocked(rateLimitRequest)
const mockFetchDetail = jest.mocked(fetchActiveAlertsDetail)
const mockFetchHarm = jest.mocked(fetchHarmWarningAlerts)
const mockCanonical = jest.mocked(loadCanonicalActiveAlerts)

const activeAlert: NWSAlertDetail = {
  id: 'urn:oid:2.49.0.1.840.0.test-1',
  headline: 'Severe Thunderstorm Warning',
  event: 'Severe Thunderstorm Warning',
  severity: 'Severe',
  urgency: 'Immediate',
  certainty: 'Observed',
  sent: '2026-12-05T16:00:00Z',
  effective: '2026-12-05T16:00:00Z',
  expires: '2099-01-01T00:00:00Z',
  ends: '2099-01-01T00:00:00Z',
  areaDesc: 'San Francisco County',
  description: 'Damaging winds expected.',
  instruction: 'Move indoors.',
  response: 'Shelter',
  sender: 'w-nws.webmaster@noaa.gov',
  senderName: 'NWS San Francisco Bay Area',
  geometry: null,
  hazard: parseNwsHazardParameters({}),
  messageType: 'Alert',
  warningEventId: 'KLOX.SV.W.0001',
  vtecAction: 'NEW',
  vtecRaw: [],
  ugc: [],
  affectedZones: [],
  motion: null,
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRateLimit.mockResolvedValue({
    allowed: true,
    headers: { 'X-RateLimit-Remaining': '42' },
    result: {
      allowed: true,
      remaining: 42,
      resetTime: Date.now() + 3_600_000,
      burstRemaining: 42,
      burstResetTime: Date.now() + 300_000,
      limit: 400,
      burstLimit: 90,
    },
  })
  mockFetchDetail.mockImplementation(async options => {
    options?.onCollection?.(new Date().toISOString())
    return [activeAlert]
  })
  mockFetchHarm.mockResolvedValue([activeAlert])
})

describe('GET /api/weather/alerts — point filter validation', () => {
  it.each([
    '?point=',
    '?point=%20%20',
    '?point=37.77junk,-122.42x',
    '?point=37.77,-122.42x',
    '?point=37.77junk,-122.42',
    '?point=37.77',
    '?point=37.77,',
    '?point=,-122.42',
    '?point=37.77,-122.42,10',
    '?point=0x25,-122.42',
    '?point=NaN,-122.42',
    '?point=37.77,Infinity',
    '?point=90.1,-122.42',
    '?point=-90.1,-122.42',
    '?point=37.77,180.1',
    '?point=37.77,-180.1',
    '?point=37.77,-122.42&point=40.0,-105.0',
  ])('rejects invalid or empty point filter with 400 and no alert lookup: %s', async (query) => {
    const response = await GET(new NextRequest(`http://localhost/api/weather/alerts${query}`))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: 'Invalid point parameter; use lat,lon in decimal degrees (WGS84).',
    })
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('42')
    expect(mockFetchDetail).not.toHaveBeenCalled()
    expect(mockFetchHarm).not.toHaveBeenCalled()
    expect(mockCanonical).not.toHaveBeenCalled()
  })

  it('preserves national alerts when point is omitted', async () => {
    const response = await GET(new NextRequest('http://localhost/api/weather/alerts'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.total).toBe(1)
    expect(body.alerts[0].id).toBe(activeAlert.id)
    expect(body.coverage).toBeUndefined()
    expect(mockFetchDetail).toHaveBeenCalledWith({ onCollection: expect.any(Function) })
  })

  it.each([null, '2026-12-28T16:58:11Z'])('does not present an unverified fallback as current (%s)', async source => {
    jest.useFakeTimers().setSystemTime(Date.parse('2026-12-28T17:02:00Z'))
    try {
      mockFetchDetail.mockImplementation(async options => {
        options?.onCollection?.(source)
        return [activeAlert]
      })
      const get = (query: string) => GET(new NextRequest('http://localhost/api/weather/alerts' + query))
      expect(await (await get('?detail=1')).json()).toMatchObject({ freshness: 'retained', alerts: [activeAlert] })
      expect((await get('')).status).toBe(503)
      expect((await get('?geojson=1')).status).toBe(503)
      mockFetchDetail.mockResolvedValueOnce([])
      expect((await get('?detail=1')).status).toBe(503)
    } finally { jest.useRealTimers() }
  })

  it('preserves unexpired cached alerts when a delayed national read cannot be refreshed', async () => {
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValueOnce({} as never)
    mockCanonical.mockResolvedValueOnce({ alerts: [activeAlert], freshness: 'delayed', observedAt: null })
    mockFetchDetail.mockRejectedValueOnce(new Error('offline'))
    const res = await GET(new NextRequest('http://localhost/api/weather/alerts?detail=1'))
    expect(await res.json()).toMatchObject({ freshness: 'retained', alerts: [activeAlert] })
  })

  it('queries point alerts for a valid US point', async () => {
    const response = await GET(new NextRequest('http://localhost/api/weather/alerts?point=37.77,-122.42'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.total).toBe(1)
    expect(body.coverage).toBeUndefined()
    expect(mockFetchDetail).toHaveBeenCalledWith({ point: { lat: 37.77, lon: -122.42 }, onCollection: expect.any(Function) })
  })

  it('returns outside-nws coverage for syntactically valid points outside NWS coverage (including near-zero exponent notation)', async () => {
    const response = await GET(new NextRequest('http://localhost/api/weather/alerts?point=51.5,1e-7'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.coverage).toBe('outside-nws')
    expect(body.alerts).toEqual([])
    expect(mockFetchDetail).not.toHaveBeenCalled()
  })

  it('returns outside-nws coverage when NWS reports a valid US-bounding-box point is out of bounds', async () => {
    mockFetchDetail.mockRejectedValueOnce(new NwsPointOutOfBoundsError())
    const response = await GET(new NextRequest('http://localhost/api/weather/alerts?point=49.0,-123.1'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.coverage).toBe('outside-nws')
    expect(body.alerts).toEqual([])
  })
})

describe('national history', () => {
  const request = new NextRequest('http://localhost/api/weather/alerts/history')
  const previous = process.env.US_ALERT_ACTIVITY_MODE
  afterEach(() => {
    if (previous === undefined) delete process.env.US_ALERT_ACTIVITY_MODE
    else process.env.US_ALERT_ACTIVITY_MODE = previous
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(null)
  })

  it('filters out the baseline and keeps private event fingerprints on the server', async () => {
    process.env.US_ALERT_ACTIVITY_MODE = 'full'
    const bucket = new Date(Date.now() - 120_000).toISOString()
    const query = {
      select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), gte: jest.fn().mockReturnThis(),
      order: jest.fn().mockResolvedValueOnce({ data: [{ bucket, warnings: 1 }] })
        .mockResolvedValueOnce({ data: [{ bucket, members: { secret: 'fingerprint' } }] }),
    }
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue({ from: () => query } as never)
    const res = await historyGET(request)
    expect(res.status).toBe(200)
    expect(query.eq).toHaveBeenCalledWith('quality', 'verified')
    expect(query.eq).toHaveBeenCalledWith('version', 1)
    expect(query.eq).toHaveBeenCalledTimes(4)
    const body = await res.json()
    expect(body.history.trace).toEqual([{ at: Date.parse(bucket), value: 1 }])
    expect(JSON.stringify(body)).not.toMatch(/secret|fingerprint|members/)
    expect(res.headers.get('Cache-Control')).toContain('private')
  })

  it.each(['shadow','summary'])('does not read the database when history is disabled in %s', async mode => {
    process.env.US_ALERT_ACTIVITY_MODE = mode
    expect((await historyGET(request)).status).toBe(503)
    expect(createServiceRoleSupabaseClient).not.toHaveBeenCalled()
  })
})

describe('production shadow period', () => {
  const env = process.env
  const start = Date.parse('2026-12-28T01:04:23Z')
  const week = 7 * 24 * 60 * 60 * 1000
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(),
  }
  const from = jest.fn(() => query)
  const detail = () => GET(new NextRequest('http://localhost/api/weather/alerts?detail=1')).then(r => r.json())
  beforeEach(() => {
    process.env = { ...env, VERCEL_ENV: 'production', US_ALERT_ACTIVITY_MODE: 'full' }
    jest.useFakeTimers().setSystemTime(start + week - 1)
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue({ from } as never)
    query.maybeSingle.mockResolvedValue({ data: { captured_at: new Date(start).toISOString() } })
    mockCanonical.mockResolvedValue({
      alerts: [activeAlert], freshness: 'fresh', observedAt: new Date(start).toISOString(),
      activity: { segments: 1, id: 'private' } as never,
    })
  })
  afterEach(() => {
    jest.useRealTimers()
    process.env = env
    jest.mocked(createServiceRoleSupabaseClient).mockReturnValue(null)
  })

  it.each(['', '?geojson=1', '?detail=1&geojson=1'])('returns unavailable to consumers without retained status labels %s', async queryString => {
    mockCanonical.mockResolvedValueOnce({ freshness: 'retained', alerts: [activeAlert], observedAt: null })
    const response = await GET(new NextRequest('http://localhost/api/weather/alerts' + queryString))
    expect(response.status).toBe(503)
    expect(mockFetchDetail).not.toHaveBeenCalled()
  })

  it('keeps an empty retained harm detail list usable alongside independent point results', async () => {
    mockCanonical.mockResolvedValue({ freshness: 'retained', alerts: [], observedAt: null })
    const read = (params: string) => GET(new NextRequest('http://localhost/api/weather/alerts?' + params))
    const response = await read('harm=1&detail=1')
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ alerts: [], freshness: 'retained' })
    for (const query of ['detail=1', 'harm=1', 'harm=1&detail=1&area=CA', 'harm=1&detail=1&geojson=1']) {
      expect((await read(query)).status).toBe(503)
    }
  })

  it('does not certify conflicting membership by retrying the same active list', async () => {
    mockCanonical.mockResolvedValue({
      alerts: [activeAlert], freshness: 'delayed', observedAt: null,
      activity: { complete: false, segments: 1, publishedAt: new Date(Date.now() - 180_000).toISOString() } as never,
    })
    expect(await detail()).toMatchObject({ freshness: 'retained', alerts: [activeAlert] })
    const res = await GET(new NextRequest('http://localhost/api/weather/alerts?detail=1&area=elsewhere'))
    expect(res.status).toBe(503)
    expect(mockFetchDetail).not.toHaveBeenCalled()
  })

  it.each([181_000, 7_200_000])('recovers live warnings after an incomplete publication stalls for %i ms', async age => {
    const publishedAt = new Date(Date.now() - age).toISOString()
    mockCanonical.mockResolvedValueOnce({
      alerts: [], freshness: 'delayed', observedAt: publishedAt,
      activity: { complete: false, segments: 0, publishedAt } as never,
    })
    expect(await detail()).toMatchObject({ freshness: 'live-fallback', alerts: [activeAlert] })
    expect(mockFetchDetail).toHaveBeenCalledTimes(1)
  })

  it('keeps both endpoints private through the first 168 hours even with an early opt-in', async () => {
    const body = await detail()
    expect(body.activityMode).toBe('shadow')
    expect(body.activity).toBeUndefined()
    expect(body.alerts[0].id).toBe(activeAlert.id)
    expect((await historyGET(new NextRequest('http://localhost/api/weather/alerts/history'))).status).toBe(503)
    expect(from).toHaveBeenCalledWith('us_alert_activity_start')
    expect(query.eq).toHaveBeenCalledWith('version', 1)
    expect(query.select).toHaveBeenCalledWith('captured_at')
    jest.setSystemTime(start + week)
    expect((await detail()).activity.id).toBe('private')
  })

  it('requires manual release after the week and fails closed on missing or failed history', async () => {
    jest.setSystemTime(start + week)
    delete process.env.US_ALERT_ACTIVITY_MODE
    expect((await detail()).activityMode).toBe('shadow')
    expect(query.maybeSingle).not.toHaveBeenCalled()
    process.env.US_ALERT_ACTIVITY_MODE = 'summary'
    query.maybeSingle.mockResolvedValueOnce({ data: null }).mockRejectedValueOnce(new Error('offline'))
    expect((await detail()).activityMode).toBe('shadow')
    expect((await detail()).activityMode).toBe('shadow')
    expect((await detail()).activityMode).toBe('summary')
  })
})
