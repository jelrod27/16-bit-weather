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
  mockFetchDetail.mockResolvedValue([activeAlert])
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
    expect(mockFetchDetail).toHaveBeenCalledWith()
  })

  it('queries point alerts for a valid US point', async () => {
    const response = await GET(new NextRequest('http://localhost/api/weather/alerts?point=37.77,-122.42'))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.total).toBe(1)
    expect(body.coverage).toBeUndefined()
    expect(mockFetchDetail).toHaveBeenCalledWith({ point: { lat: 37.77, lon: -122.42 } })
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
