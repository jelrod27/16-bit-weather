import type { GeocodedLocation } from '@/lib/weather/weather-geocoding'

// Open-Meteo's first results for the international cities with custom scenes.
// Use the search coordinates, not the approximate centers of the illustrations.
// Only bare slugs match. Qualified names such as London, Ontario still geocode.
const cities = new Map<string, GeocodedLocation>([
  ['london', { lat: 51.50853, lon: -0.12574, displayName: 'London, England, GB', country: 'GB' }],
  ['paris', { lat: 48.85341, lon: 2.3488, displayName: 'Paris, Île-de-France Region, FR', country: 'FR' }],
  ['toronto', { lat: 43.65333, lon: -79.38389, displayName: 'Toronto, Ontario, CA', country: 'CA' }],
  ['sydney', { lat: -33.86785, lon: 151.20732, displayName: 'Sydney, New South Wales, AU', country: 'AU' }],
  ['tokyo', { lat: 35.6895, lon: 139.69171, displayName: 'Tokyo, Tokyo, JP', country: 'JP' }],
])

export function featuredCityLocation(slug: string) {
  return cities.get(slug)
}
