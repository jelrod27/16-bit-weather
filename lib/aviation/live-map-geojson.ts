import { aircraftMarker } from '@/lib/aviation/airplane-icon'
import { sampleGreatCircle } from '@/lib/aviation/route-corridor'
import type { RouteFix } from '@/lib/aviation/nasr'
import type { Aircraft } from '@/lib/aviation/aircraft-types'
import { cartoVoyagerTileUrls } from '@/lib/maps/carto-basemap'
import type { MapOptions } from 'maplibre-gl'

type MapStyleSpec = Exclude<NonNullable<MapOptions['style']>, string>

type FeatureCollection = {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    id?: string
    properties: Record<string, string | number>
    geometry:
      | { type: 'Point'; coordinates: [number, number] }
      | { type: 'LineString'; coordinates: Array<[number, number]> }
  }>
}

export const AIRCRAFT_LAYER_ID = 'aircraft-icon'
export const AIRCRAFT_LABEL_LAYER_ID = 'aircraft-label'

export const POLL_MS = 5_000
export const MOVE_FETCH_DEBOUNCE_MS = 400
export const DEFAULT_CENTER: [number, number] = [-98.35, 39.5]
export const DEFAULT_ZOOM = 5

// Match the travel advisory map's fallback when CARTO has no configured key.
const hasCartoKey = Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim())
export const AIRCRAFT_MAP_STYLE: MapStyleSpec = {
  version: 8,
  sources: {
    basemap: {
      type: 'raster',
      tiles: hasCartoKey ? cartoVoyagerTileUrls() : ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      maxzoom: hasCartoKey ? 20 : 19,
      tileSize: 256,
      attribution: (hasCartoKey ? '© <a href="https://carto.com/">CARTO</a> ' : '')
        + '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  layers: [
    {
      id: 'basemap',
      type: 'raster',
      source: 'basemap',
    },
  ],
}

export type RouteMapEndpoints = {
  origin: { lat: number; lon: number; label?: string }
  destination: { lat: number; lon: number; label?: string }
}

export function toFeatureCollection(aircraft: Aircraft[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: aircraft.map((a) => ({
      type: 'Feature',
      id: a.icao24,
      properties: {
        icao24: a.icao24,
        callsign: a.callsign ?? '',
        track: a.trackDeg ?? 0,
        marker: aircraftMarker(a.typeCode),
      },
      geometry: {
        type: 'Point',
        coordinates: [a.lon, a.lat],
      },
    })),
  }
}

export function radiusForZoom(zoom: number): number {
  if (zoom < 4) return 250
  if (zoom < 5) return 200
  if (zoom < 6) return 150
  if (zoom < 7) return 100
  if (zoom < 8) return 60
  return 40
}

export function emptyLineCollection(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] }
}

interface RoutePlot {
  data: FeatureCollection
  coordinates: Array<[number, number]>
  fixCount: number
  hasLine: boolean
}

export function routePlot(
  endpoints?: RouteMapEndpoints | null,
  fixes?: (RouteFix | null)[],
): RoutePlot {
  const data = emptyLineCollection()
  const coordinates: Array<[number, number]> = []
  const points = fixes
    ? (endpoints ? [endpoints.origin, ...fixes, endpoints.destination] : fixes)
    : endpoints ? sampleGreatCircle(endpoints.origin, endpoints.destination, 48) : []
  let segment: Array<[number, number]> = []
  let fixCount = 0
  let hasLine = false
  for (const point of points) {
    // A missing fix or procedure separates independent stretches of the filing.
    if (!point) {
      segment = []
      continue
    }
    const { lon, lat } = point
    const prev = coordinates.at(-1)
    const lng = prev ? lon + 360 * Math.round((prev[0] - lon) / 360) : lon
    const pair: [number, number] = [lng, lat]
    if (segment.length && prev?.[0] === lng && prev[1] === lat) continue
    segment.push(pair)
    coordinates.push(pair)
    if (segment.length === 2) {
      hasLine = true
      data.features.push({
        type: 'Feature', properties: { kind: fixes ? 'filed' : 'estimated' },
        geometry: { type: 'LineString', coordinates: segment },
      })
    }
    if ('name' in point && typeof point.name === 'string') {
      fixCount++
      data.features.push({
        type: 'Feature', properties: { label: point.name },
        geometry: { type: 'Point', coordinates: pair },
      })
    }
  }
  return { data, coordinates, fixCount, hasLine }
}

export function airportPointsCollection(
  endpoints: RouteMapEndpoints | null | undefined,
): FeatureCollection {
  if (!endpoints) return emptyLineCollection()
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { label: endpoints.origin.label ?? 'DEP', role: 'origin' },
        geometry: {
          type: 'Point',
          coordinates: [endpoints.origin.lon, endpoints.origin.lat],
        },
      },
      {
        type: 'Feature',
        properties: { label: endpoints.destination.label ?? 'ARR', role: 'destination' },
        geometry: {
          type: 'Point',
          coordinates: [endpoints.destination.lon, endpoints.destination.lat],
        },
      },
    ],
  }
}

export function trailLineCollection(
  trail: Array<{ lat: number; lon: number }> | undefined,
): FeatureCollection {
  if (!trail || trail.length < 2) return emptyLineCollection()
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { kind: 'trail' },
        geometry: {
          type: 'LineString',
          coordinates: trail.map((p) => [p.lon, p.lat]),
        },
      },
    ],
  }
}
