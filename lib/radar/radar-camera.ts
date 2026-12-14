import { RAINVIEWER_MAX_ZOOM } from './rainviewer/constants'

export interface RadarCenter {
  latitude: number
  longitude: number
}

export interface RadarCamera extends RadarCenter {
  zoom: number
}

// Ground width in Web Mercator at this latitude, using 256 CSS pixels at z0.
export function localRadarZoom(latitude: number, width: number): number {
  const circumference = 40_075_017 * Math.cos(Math.min(Math.abs(latitude), 85) * Math.PI / 180)
  const zoom = Math.log2(circumference * width / (256 * 65_000))
  return Math.min(RAINVIEWER_MAX_ZOOM, Math.max(1, zoom))
}

export function parseRadarCenter(value: string | null): RadarCenter | null {
  const pair = value?.split(',')
  if (pair?.length !== 2 || pair.some(part => !part.trim())) return null
  const [latitude, longitude] = pair.map(Number)
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 85.051129
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null
  return { latitude, longitude }
}
