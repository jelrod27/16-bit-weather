import { act, renderHook } from '@testing-library/react'
import { parseWinterPlace, useWinterPlace } from '@/hooks/use-winter-place'
import { readSkyContext } from '@/lib/sky/context'
import {
  getStargazerHref,
  getStargazerShareHref,
  parseStargazerCoordinates,
  readStargazerContext,
} from '@/lib/stargazer/context'
import { formatCoordinateParam } from '@/lib/utils/coordinates'
import { getReadYourSkyHref, getWeatherJourneyLinks } from '@/lib/weather/journey'

const NEAR_ZERO_CASES = [
  { label: 'Greenwich positive 1e-7', lat: 51.5, lon: 0.0000001, expectedLat: 51.5, expectedLon: 0.0000001 },
  { label: 'Greenwich negative -1e-7', lat: 51.5, lon: -0.0000001, expectedLat: 51.5, expectedLon: -0.0000001 },
  { label: 'signed near-zero equator/meridian', lat: -0.0000001, lon: 0.0000001, expectedLat: -0.0000001, expectedLon: 0.0000001 },
  { label: 'rounds to zero positive', lat: 51.5, lon: 1e-12, expectedLat: 51.5, expectedLon: 0 },
  { label: 'rounds to zero negative', lat: -1e-12, lon: -1e-12, expectedLat: 0, expectedLon: 0 },
  { label: 'negative zero', lat: -0, lon: -0, expectedLat: 0, expectedLon: 0 },
] as const

describe('near-zero coordinate link round-trips (#741)', () => {
  it('formats near-zero coordinates without exponent notation or -0', () => {
    expect(formatCoordinateParam(0.0000001)).toBe('0.0000001')
    expect(formatCoordinateParam(-0.0000001)).toBe('-0.0000001')
    expect(formatCoordinateParam(1e-12)).toBe('0')
    expect(formatCoordinateParam(-1e-12)).toBe('0')
    expect(formatCoordinateParam(-0)).toBe('0')
    expect(formatCoordinateParam(-0.01, 1)).toBe('0')
  })

  it.each(NEAR_ZERO_CASES)('round-trips Read your sky links for $label', ({ lat, lon, expectedLat, expectedLon }) => {
    const href = getReadYourSkyHref({ location: 'Greenwich, UK', coordinates: { lat, lon }, timezone: 'Europe/London' })
    const url = new URL(href, 'https://www.16bitweather.co')
    expect(url.searchParams.get('lon')).not.toMatch(/[eE]/)

    const context = readSkyContext(url.searchParams)
    expect(context.coordinates).toEqual({ lat: expectedLat, lon: expectedLon })
    expect(context.label).toBe('Greenwich, UK')
  })

  it.each(NEAR_ZERO_CASES)('round-trips Stargazer links for $label', ({ lat, lon, expectedLat, expectedLon }) => {
    const href = getStargazerHref({
      coordinates: { lat, lon },
      invalidCoordinates: false,
      label: 'Greenwich',
      at: null,
      equipment: 'eyes',
      timeZone: 'Europe/London',
      from: 'start',
    })
    const url = new URL(href, 'https://www.16bitweather.co')
    expect(url.searchParams.get('lon')).not.toMatch(/[eE]/)

    const context = readStargazerContext(url.searchParams)
    expect(context.invalidCoordinates).toBe(false)
    expect(context.coordinates).toEqual({ lat: expectedLat, lon: expectedLon })
  })

  it('round-trips Stargazer public share links when values round to 0 at 0.1-degree precision', () => {
    const href = getStargazerShareHref({
      coordinates: { lat: -0.01, lon: -0.0000001 },
      invalidCoordinates: false,
      label: 'Prime Meridian',
      at: null,
      equipment: 'eyes',
      from: 'start',
    })
    const url = new URL(href, 'https://www.16bitweather.co')
    expect(url.searchParams.get('lat')).toBe('0')
    expect(url.searchParams.get('lon')).toBe('0')

    const context = readStargazerContext(url.searchParams)
    expect(context.invalidCoordinates).toBe(false)
    expect(context.coordinates).toEqual({ lat: 0, lon: 0 })
  })

  it.each(NEAR_ZERO_CASES)('round-trips Winter location links for $label', ({ lat, lon, expectedLat, expectedLon }) => {
    window.history.replaceState(null, '', '/winter')
    const { result } = renderHook(() => useWinterPlace())

    act(() => {
      result.current.selectPlace({ name: 'Greenwich', lat, lon })
    })

    const params = new URLSearchParams(window.location.search)
    expect(params.get('lon')).not.toMatch(/[eE]/)

    const parsed = parseWinterPlace(params)
    expect(parsed).toEqual({ name: 'Greenwich', lat: expectedLat, lon: expectedLon })
  })

  it('keeps weather journey links free of exponent notation for near-zero coordinates', () => {
    const links = getWeatherJourneyLinks({ location: 'Greenwich', coordinates: { lat: 51.5, lon: 0.0000001 } })
    expect(new URL(links.radar, 'https://www.16bitweather.co').searchParams.get('lon')).toBe('0.0000001')
    expect(new URL(links.hourly, 'https://www.16bitweather.co').searchParams.get('lon')).toBe('0.0000001')
    expect(new URL(links.forecast, 'https://www.16bitweather.co').searchParams.get('location')).toBe('51.5,0.0000001')
  })

  it('accepts direct exponent-notation coordinates in Read your sky, Stargazer, and Winter readers', () => {
    const params = new URLSearchParams('lat=51.5&lon=1e-7&label=Greenwich&place=Greenwich')
    expect(readSkyContext(params).coordinates).toEqual({ lat: 51.5, lon: 1e-7 })
    expect(readStargazerContext(params).coordinates).toEqual({ lat: 51.5, lon: 1e-7 })
    expect(parseWinterPlace(params)).toEqual({ name: 'Greenwich', lat: 51.5, lon: 1e-7 })

    const signed = new URLSearchParams({ lat: '-1e-7', lon: '+5e-8' })
    expect(parseStargazerCoordinates(signed.get('lat'), signed.get('lon'))).toEqual({ lat: -1e-7, lon: 5e-8 })
    expect(parseWinterPlace(signed)).toMatchObject({ lat: -1e-7, lon: 5e-8 })
  })

  it.each([
    ['malformed suffix', '51.5junk', '0'],
    ['hex literal', '0x10', '0'],
    ['incomplete exponent', '1e', '0'],
    ['NaN', 'NaN', '0'],
    ['Infinity', 'Infinity', '0'],
    ['overflow exponent', '1e400', '0'],
    ['whitespace', ' 51.5 ', '0'],
    ['lat out of range', '90.1', '0'],
    ['lon out of range', '51.5', '-180.1'],
  ])('continues rejecting invalid coordinates (%s)', (_label, lat, lon) => {
    const params = new URLSearchParams({ lat, lon })
    expect(parseStargazerCoordinates(lat, lon)).toBeNull()
    expect(readSkyContext(params).coordinates).toBeNull()
    expect(readStargazerContext(params).invalidCoordinates).toBe(true)
    expect(parseWinterPlace(params)).toBeNull()
  })

  it('drops non-finite or out-of-range coordinates instead of writing 0 in Stargazer links', () => {
    for (const bad of [
      { lat: NaN, lon: 0 },
      { lat: 51.5, lon: Infinity },
      { lat: 95, lon: 0 },
      { lat: 0, lon: -185 },
    ]) {
      const shareUrl = new URL(
        getStargazerShareHref({
          coordinates: bad,
          invalidCoordinates: false,
          label: 'Invalid',
          at: null,
          equipment: 'eyes',
          from: 'start',
        }),
        'https://www.16bitweather.co',
      )
      expect(shareUrl.searchParams.get('lat')).toBeNull()
      expect(shareUrl.searchParams.get('lon')).toBeNull()
    }
  })

  it('continues rejecting duplicate Winter coordinate parameters', () => {
    expect(parseWinterPlace(new URLSearchParams('lat=51.5&lat=51.6&lon=0'))).toBeNull()
    expect(parseWinterPlace(new URLSearchParams('lat=51.5&lon=0&lon=1e-7'))).toBeNull()
  })
})
