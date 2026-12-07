import {
  parseRadarCoordinateTarget,
  resolveRadarSelectedPlace,
} from '@/lib/radar/radar-location-target'

describe('parseRadarCoordinateTarget', () => {
  it('returns an exact target for a valid lat/lon-only warning link', () => {
    const params = new URLSearchParams('lat=39.8000&lon=-105.0000')

    expect(parseRadarCoordinateTarget(params)).toEqual({
      latitude: 39.8,
      longitude: -105,
      label: '39.8000, -105.0000',
    })
  })

  it.each([
    'lat=&lon=-105',
    'lat=91&lon=-105',
    'lat=39.8&lon=-181',
    'lat=abc&lon=-105',
  ])('rejects invalid coordinate pair %s', (query) => {
    expect(parseRadarCoordinateTarget(new URLSearchParams(query))).toBeNull()
  })
})

describe('resolveRadarSelectedPlace', () => {
  it('omits the selected-place marker for warning links that only carry midpoint coordinates', () => {
    expect(
      resolveRadarSelectedPlace({
        coordinateTarget: {
          latitude: 35.4676,
          longitude: -97.5164,
          label: '35.4676, -97.5164',
        },
        warningId: 'urn:oid:2.49.0.1.840.0.warning-1',
      }),
    ).toBeNull()
  })

  it('keeps the selected-place marker for direct coordinate links without a warning', () => {
    expect(
      resolveRadarSelectedPlace({
        coordinateTarget: {
          latitude: 0,
          longitude: 0,
          label: '0.0000, 0.0000',
        },
        warningId: null,
      }),
    ).toEqual({
      latitude: 0,
      longitude: 0,
    })
  })

  it('anchors the selected-place marker when explicit weatherData coordinates exist alongside a warning', () => {
    expect(
      resolveRadarSelectedPlace({
        weatherCoordinates: { lat: 39.7392, lon: -104.9903 },
        coordinateTarget: null,
        warningId: 'urn:oid:2.49.0.1.840.0.warning-1',
      }),
    ).toEqual({
      latitude: 39.7392,
      longitude: -104.9903,
    })
  })
})
