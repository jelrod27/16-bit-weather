/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/weather/rainfall-outlook/route'

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}))

const now = Date.parse('2026-12-15T12:00Z')
function outlook(end: number): Response {
  return Response.json({ type: 'FeatureCollection', features: [{
    type: 'Feature',
    properties: { dn: 2, PRODUCT: 'Day 1 Excessive Rainfall Potential Forecast',
      ISSUE_TIME: '202612150900', START_TIME: '202612151000', END_TIME: new Date(end).toISOString() },
    geometry: { type: 'Polygon', coordinates: [[[-100, 34], [-95, 34], [-95, 38], [-100, 34]]] },
  }] })
}

const request = () => GET(new NextRequest('http://localhost/api/weather/rainfall-outlook?day=1'))

beforeEach(() => { jest.spyOn(Date, 'now').mockReturnValue(now) })
afterEach(() => jest.restoreAllMocks())

it('keeps the normal WPC fetch cache and caps CDN lifetime at expiry', async () => {
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce(outlook(now + 30_000))
  const response = await request()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith('https://www.wpc.ncep.noaa.gov/exper/eromap/geojson/Day1_Latest.geojson',
    expect.objectContaining({ next: { revalidate: 300 } }))
  expect(response.headers.get('cache-control')).toBe('public, s-maxage=30')
})

it.each([0, 3600_000])('refetches an expired outlook once, even when the replacement expires in %i ms', async delay => {
  const fetch = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(outlook(now)).mockResolvedValueOnce(outlook(now + delay))
  const response = await request()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch).toHaveBeenNthCalledWith(2, fetch.mock.calls[0][0], expect.objectContaining({ cache: 'no-store' }))
  expect((await response.json()).end).toBe(now + delay)
  expect(response.headers.get('cache-control')).toBe(delay ? 'public, s-maxage=300' : 'no-store')
})
