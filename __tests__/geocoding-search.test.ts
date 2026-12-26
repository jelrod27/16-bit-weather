import { geocodingSearchParams } from '@/lib/geocoding/search-params'

describe('Geocoding search forms', () => {
  it('uses reverse mode for coordinates and keeps city and ZIP searches distinct', () => {
    expect(geocodingSearchParams(' -33.8, +151.2 ', 5).toString()).toBe('lat=-33.8&lon=151.2')
    expect(geocodingSearchParams(' Paris, TX ', 5).toString()).toBe('q=Paris%2C+TX&limit=5')
    expect(geocodingSearchParams('94105').toString()).toBe('q=94105&limit=1')
  })

  it.each(['', '  ', '91, 2', '1,-183'])('rejects %s before requesting a lookup', value => {
    expect(() => geocodingSearchParams(value)).toThrow()
  })
})
