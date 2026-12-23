import { slugToDisplayName } from '@/lib/city-slug'

/** Stable slugs for crawlable internal links — aligned with GSC query demand. */
export const FEATURED_CITY_SLUGS = [
  'boston-ma',
  'atlanta-ga',
  'denver-co',
  'pittsburgh-pa',
  'new-york-ny',
  'chicago-il',
  'los-angeles-ca',
  'houston-tx',
  'phoenix-az',
  'philadelphia-pa',
  'seattle-wa',
  'miami-fl',
  'dallas-tx',
  'cleveland-oh',
  'sacramento-ca',
  'indianapolis-in',
  'virginia-beach-va',
  'honolulu-hi',
] as const

// PageWrapper is a client component. Keep the full climate catalog out of
// its bundle and verify the labels against the catalog in the unit test.
const featuredCities = FEATURED_CITY_SLUGS.map(slug => {
  const separator = slug.lastIndexOf('-')
  const name = slugToDisplayName(slug.slice(0, separator))
  const state = slug.slice(separator + 1).toUpperCase()
  return { slug, name, state, label: name + ', ' + state }
})

export function getFeaturedCities(): typeof featuredCities {
  return featuredCities
}
