export type ObservationKind = 'satellite' | 'lightning'

export interface ObservationLayer {
  name: string
  title: string
  times: number[]
}

export const SERVICES = {
  satellite: 'https://nowcoast.noaa.gov/geoserver/observations/satellite/ows',
  lightning: 'https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows',
  radar: 'https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows',
}

export function observationAt(times: number[], frame: number, maxMinutes: number): number | null {
  let best = -Infinity
  for (const time of times) if (time <= frame && time > best) best = time
  return frame - best <= maxMinutes * 60000 ? best : null
}

export function observationRegion(lat: number, lon: number): 'east' | 'west' | null {
  // Restrict the pilot to continental-US map centers within the regional composites.
  if (lat < 24 || lat > 50 || lon < -125 || lon > -66) return null
  return lon < -105 ? 'west' : 'east'
}
