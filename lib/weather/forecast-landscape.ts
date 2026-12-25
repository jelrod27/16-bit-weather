import { haversineKm } from '@/lib/aviation/route-corridor'
import type { LatLon } from '@/lib/aviation/route-corridor'
import type { CITY_DATA } from '@/lib/cities'

type Area = readonly [lat: number, lon: number, radiusKm: number, illustration: string]

// Keep the SEO copy and search catalog out of the browser bundle. A type check
// covers new slugs, and the catalog test checks the lightweight pin coordinates.
export const forecastAtlas = {
  'albuquerque-nm': [35.0853, -106.6056, 18, 'desert'],
  'anaheim-ca': [33.8366, -117.9143, 18, 'palm-coast'],
  'anchorage-ak': [61.2181, -149.9003, 18, 'foothills'],
  'atlanta-ga': [33.749, -84.388, 18, 'woodland'],
  'aurora-co': [39.7294, -104.8319, 18, 'rockies'],
  'austin-tx': [30.2672, -97.7431, 18, 'austin'],
  'baltimore-md': [39.2904, -76.6122, 18, 'harbor'],
  'baton-rouge-la': [30.4515, -91.1871, 18, 'river'],
  'boise-id': [43.615, -116.2023, 18, 'foothills'],
  'boston-ma': [42.3601, -71.0589, 18, 'harbor'],
  'buffalo-ny': [42.8864, -78.8784, 18, 'lakeshore'],
  'chandler-az': [33.3062, -111.8413, 18, 'sonoran'],
  'charlotte-nc': [35.2271, -80.8431, 18, 'woodland'],
  'chesapeake-va': [36.7682, -76.2875, 18, 'harbor'],
  'chicago-il': [41.8781, -87.6298, 32, 'chicago'],
  'chula-vista-ca': [32.6401, -117.0842, 18, 'palm-coast'],
  'cincinnati-oh': [39.1031, -84.512, 18, 'river'],
  'cleveland-oh': [41.4993, -81.6944, 18, 'lakeshore'],
  'colorado-springs-co': [38.8339, -104.8214, 38, 'rockies'],
  'columbus-oh': [39.9612, -82.9988, 18, 'metro'],
  'corpus-christi-tx': [27.8006, -97.3964, 18, 'palm-coast'],
  'dallas-tx': [32.7767, -96.797, 18, 'metro'],
  'denver-co': [39.7392, -104.9903, 61, 'rockies'],
  'detroit-mi': [42.3314, -83.0458, 18, 'lakeshore'],
  'durham-nc': [35.994, -78.8986, 18, 'woodland'],
  'el-paso-tx': [31.7619, -106.485, 18, 'desert'],
  'fort-wayne-in': [41.0793, -85.1394, 18, 'prairie'],
  'fort-worth-tx': [32.7555, -97.3308, 18, 'metro'],
  'fremont-ca': [37.5485, -121.9886, 18, 'east-bay'],
  'fresno-ca': [36.7378, -119.7871, 18, 'foothills'],
  'garland-tx': [32.9126, -96.6389, 18, 'metro'],
  'gilbert-az': [33.3528, -111.789, 18, 'sonoran'],
  'glendale-az': [33.5387, -112.186, 18, 'sonoran'],
  'greensboro-nc': [36.0726, -79.792, 18, 'woodland'],
  'henderson-nv': [36.0395, -114.9817, 18, 'strip'],
  'hialeah-fl': [25.8576, -80.2781, 18, 'palm-coast'],
  'honolulu-hi': [21.3099, -157.8581, 18, 'palm-coast'],
  'houston-tx': [29.7604, -95.3698, 18, 'metro'],
  'indianapolis-in': [39.7684, -86.1581, 18, 'metro'],
  'irvine-ca': [33.6846, -117.8265, 18, 'palm-coast'],
  'irving-tx': [32.814, -96.9489, 18, 'metro'],
  'jacksonville-fl': [30.3322, -81.6557, 18, 'river'],
  'jersey-city-nj': [40.7282, -74.0776, 18, 'new-york'],
  'kansas-city-mo': [39.0997, -94.5786, 18, 'river'],
  'laredo-tx': [27.5306, -99.4803, 18, 'desert'],
  'las-vegas-nv': [36.1699, -115.1398, 18, 'strip'],
  'lexington-ky': [38.0406, -84.5037, 18, 'prairie'],
  'lincoln-ne': [40.8136, -96.7026, 18, 'prairie'],
  'long-beach-ca': [33.7701, -118.1937, 18, 'palm-coast'],
  'los-angeles-ca': [34.0522, -118.2437, 45, 'los-angeles'],
  'louisville-ky': [38.2527, -85.7585, 18, 'river'],
  'lubbock-tx': [33.5779, -101.8552, 18, 'prairie'],
  'madison-wi': [43.0731, -89.4012, 18, 'lakeshore'],
  'memphis-tn': [35.1495, -90.049, 18, 'river'],
  'mesa-az': [33.4152, -111.8315, 18, 'sonoran'],
  'miami-fl': [25.7617, -80.1918, 30, 'palm-coast'],
  'milwaukee-wi': [43.0389, -87.9065, 18, 'lakeshore'],
  'minneapolis-mn': [44.9778, -93.265, 18, 'river'],
  'nashville-tn': [36.1627, -86.7816, 18, 'river'],
  'new-orleans-la': [29.9511, -90.0715, 18, 'river'],
  'new-york-ny': [40.7128, -74.006, 32, 'new-york'],
  'newark-nj': [40.7357, -74.1724, 18, 'new-york'],
  'norfolk-va': [36.8508, -76.2859, 18, 'harbor'],
  'north-las-vegas-nv': [36.1989, -115.1175, 18, 'strip'],
  'oakland-ca': [37.8044, -122.2712, 18, 'golden-gate'],
  'oklahoma-city-ok': [35.4676, -97.5164, 18, 'prairie'],
  'omaha-ne': [41.2565, -95.9345, 18, 'river'],
  'orlando-fl': [28.5383, -81.3792, 18, 'woodland'],
  'philadelphia-pa': [39.9526, -75.1652, 18, 'river'],
  'phoenix-az': [33.4484, -112.074, 58, 'sonoran'],
  'pittsburgh-pa': [40.4406, -79.9959, 18, 'river'],
  'plano-tx': [33.0198, -96.6989, 18, 'metro'],
  'portland-or': [45.5152, -122.6784, 18, 'foothills'],
  'raleigh-nc': [35.7796, -78.6382, 18, 'woodland'],
  'reno-nv': [39.5296, -119.8138, 18, 'foothills'],
  'richmond-va': [37.5407, -77.436, 18, 'river'],
  'riverside-ca': [33.9806, -117.3755, 18, 'foothills'],
  'sacramento-ca': [38.5816, -121.4944, 18, 'river'],
  'salt-lake-city-ut': [40.7608, -111.891, 18, 'foothills'],
  'san-antonio-tx': [29.4241, -98.4936, 18, 'river'],
  'san-bernardino-ca': [34.1083, -117.2898, 18, 'foothills'],
  'san-diego-ca': [32.7157, -117.1611, 26, 'palm-coast'],
  'san-francisco-ca': [37.7749, -122.4194, 26, 'golden-gate'],
  'san-jose-ca': [37.3382, -121.8863, 18, 'foothills'],
  'santa-ana-ca': [33.7455, -117.8677, 18, 'palm-coast'],
  'scottsdale-az': [33.4942, -111.9261, 18, 'sonoran'],
  'seattle-wa': [47.6062, -122.3321, 29, 'seattle'],
  'spokane-wa': [47.6588, -117.426, 18, 'foothills'],
  'st-louis-mo': [38.627, -90.1994, 18, 'gateway'],
  'st-paul-mn': [44.9537, -93.09, 18, 'river'],
  'st-petersburg-fl': [27.7676, -82.6403, 18, 'palm-coast'],
  'stockton-ca': [37.9577, -121.2908, 18, 'river'],
  'tampa-fl': [27.9506, -82.4572, 18, 'palm-coast'],
  'toledo-oh': [41.6528, -83.5379, 18, 'lakeshore'],
  'tucson-az': [32.2226, -110.9747, 40, 'sonoran'],
  'tulsa-ok': [36.154, -95.9928, 18, 'river'],
  'virginia-beach-va': [36.8529, -75.978, 18, 'harbor'],
  'washington-dc': [38.9072, -77.0369, 18, 'district'],
  'wichita-ks': [37.6872, -97.3301, 18, 'prairie'],
  'winston-salem-nc': [36.0999, -80.2442, 18, 'woodland'],
} as const satisfies Record<keyof typeof CITY_DATA, Area>

const extraAreas = [
  [37.69, -121.87, 23, 'east-bay'],
  [51.5074, -0.1278, 27, 'london'],
  [48.8566, 2.3522, 23, 'paris'],
  [43.6532, -79.3832, 25, 'toronto'],
  [35.6762, 139.6503, 28, 'tokyo'],
  [-33.8688, 151.2093, 24, 'sydney'],
] as const satisfies readonly Area[]

const areas = [...Object.values(forecastAtlas), ...extraAreas]
export type Landscape = typeof areas[number][3] | 'horizon'

/** Prefer the nearest eligible center, including in overlapping metros. */
export function forecastLandscape(pin?: LatLon): Landscape {
  if (!pin || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lon)
    || Math.abs(pin.lat) > 90 || Math.abs(pin.lon) > 180) return 'horizon'

  let closest = Infinity
  let scene: Landscape = 'horizon'
  for (const [lat, lon, radius, illustration] of areas) {
    // A degree of latitude spans over 110 km. Skip distant rows before doing trig.
    if (Math.abs(pin.lat - lat) * 110 > radius) continue
    const distance = haversineKm(pin, { lat, lon })
    if (distance <= radius && distance < closest) {
      scene = illustration
      closest = distance
    }
  }
  return scene
}
