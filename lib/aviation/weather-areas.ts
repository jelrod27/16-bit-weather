import type { Feature, Polygon } from 'geojson'

export type AdvisoryType = 'SIGMET' | 'AIRMET'
export type WeatherArea = Feature<Polygon, {
  id: string
  type: AdvisoryType
  hazard: string
  validFrom: string
  validTo: string
}>

export interface WeatherAreas {
  areas: WeatherArea[]
  complete: boolean
}

export const AREA_COLORS = { SIGMET: '#c02645', AIRMET: '#7540be' }

export function activeAreas(data: WeatherAreas, now: number): WeatherAreas {
  const areas = data.areas.filter(({ properties: { validFrom, validTo } }) =>
    Date.parse(validFrom) <= now && now < Date.parse(validTo))
  return { areas, complete: data.complete && areas.length === data.areas.length }
}
