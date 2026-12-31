import type { FeatureLike } from 'ol/Feature'
import Point from 'ol/geom/Point'
import RenderFeature from 'ol/render/Feature'
import { Fill, Stroke, Style, Text } from 'ol/style'
import type { RadarTilePreferences } from '@/lib/radar/radar-url-state'
import { HIGHWAY_WIDTH, RADAR_MAP, placeSize, roadNumber } from '@/lib/radar/radar-geography'

function line(color: string, width: number, lineDash?: number[]): Style {
  return new Style({ stroke: new Stroke({ color, width, lineDash }) })
}

const water = new Style({ fill: new Fill({ color: RADAR_MAP.water }) })
const park = new Style({ fill: new Fill({ color: RADAR_MAP.park }) })
const river = line('#a4c8da', 1.5)
const border = line(RADAR_MAP.border, 1.6)
const highway = line(RADAR_MAP.highway, HIGHWAY_WIDTH)
const states = [line('rgba(255,255,255,0.94)', 3.6), line(RADAR_MAP.state, 1.9)]
const darkWater = new Style({ fill: new Fill({ color: '#122438' }) })
const darkPark = new Style({ fill: new Fill({ color: '#223e39' }) })
const darkBorder = line('#efedf7', 1.6)

export function stateStyle(feature: FeatureLike): Style[] | undefined {
  if (feature.get('layer') === 'boundary' && Number(feature.get('admin_level')) === 4 && !feature.get('maritime')) return states
}
const majorRoad = line(RADAR_MAP.primary, 1.7)
const secondary = line('#c2c2b8', 1.2)
const street = line('#d6d5ca', 0.8)
export const countyOverviewStyle = line(RADAR_MAP.county, 0.8)
const county = [line('rgba(255,255,255,0.72)', 2.6), line(RADAR_MAP.county, 1.25, [6, 4])]

function zoomLevel(resolution: number): number {
  return Math.log2(156543.03392804097 / resolution)
}

export function terrainStyle(feature: FeatureLike, resolution: number, base: RadarTilePreferences['basemap'] = 'light'): Style | undefined {
  const dark = base === 'dark'
  const kind = feature.get('class')
  if ((base === 'satellite' || base === 'terrain') && !['boundary', 'transportation'].includes(feature.get('layer'))) return
  const zoom = zoomLevel(resolution)
  switch (feature.get('layer')) {
    case 'water': return dark ? darkWater : water
    case 'waterway': return zoom >= 9 && kind === 'river' ? river : undefined
    case 'landcover': return kind === 'wood' || kind === 'grass' ? (dark ? darkPark : park) : undefined
    case 'boundary': return Number(feature.get('admin_level')) < 4 && !feature.get('maritime') ? (dark ? darkBorder : border) : undefined
    case 'transportation':
      if (kind === 'motorway' || kind === 'trunk') return highway
      if (kind === 'primary') return majorRoad
      if (zoom >= 9 && (kind === 'secondary' || kind === 'tertiary')) return secondary
      if (zoom >= 11 && (kind === 'minor' || kind === 'service')) return street
  }
}

export function placeLabel(text: string, size: number, offsetY = 0, outline = 0): Style {
  return new Style({
    text: new Text({
      text, offsetY, font: 'bold ' + size + 'px Arial, sans-serif',
      fill: new Fill({ color: RADAR_MAP.label }),
      stroke: new Stroke({ color: '#fff', width: 4 + outline * 1.5 }),
      padding: [3, 5, 3, 5],
    }),
    zIndex: size,
  })
}

export function countyStyle(feature: FeatureLike, resolution: number): Style | Style[] | undefined {
  if (feature.get('layer') === 'edges') {
    const border = feature.get('border')
    if (!border || zoomLevel(resolution) < 9.5) return county
    // At local scale a county's interior label can be many screens away.
    return [...county, new Style({ text: new Text({
      text: String(border).replace(/ County\b/g, ' Co.').toUpperCase(),
      placement: 'line', offsetY: -9, repeat: 525, font: 'bold 11px Arial, sans-serif',
      fill: new Fill({ color: '#604565' }), stroke: new Stroke({ color: '#fff', width: 3 }),
    }) })]
  }
  if (zoomLevel(resolution) < 8.5) return
  return new Style({
    text: new Text({
      text: String(feature.get('NAMELSAD')).toUpperCase(),
      font: 'bold 12px Arial, sans-serif',
      fill: new Fill({ color: '#604565' }),
      stroke: new Stroke({ color: '#fff', width: 4 }),
      padding: [5, 8, 5, 8],
    }),
  })
}

// A divided road often has many parallel parts. Use a single anchor on the longest part.
function routeAnchor(feature: RenderFeature): Point {
  if (feature.getType() === 'LineString') return new Point(feature.getFlatMidpoint())
  const ends = feature.getEnds() ?? []
  const coords = feature.getFlatCoordinates()
  const midpoints = feature.getFlatMidpoints()
  let longest = -1
  let index = 0
  let start = 0
  ends.forEach((end, part) => {
    let length = 0
    for (let i = start + 2; i < end; i += 2) {
      length += Math.hypot(coords[i] - coords[i - 2], coords[i + 1] - coords[i - 1])
    }
    if (length > longest) {
      longest = length
      index = part * 2
    }
    start = end
  })
  return new Point(midpoints.slice(index, index + 2))
}

export function referenceStyle(feature: FeatureLike, resolution: number, selected?: { name: string; point: number[] }, options?: RadarTilePreferences): Style | undefined {
  const zoom = zoomLevel(resolution)
  const name = feature.get('name:en') || feature.get('name')
  if (feature.get('layer') === 'place' && typeof name === 'string') {
    if (selected && name.toLowerCase() === selected.name) {
      const extent = feature.getGeometry()?.getExtent()
      if (extent && Math.hypot(extent[0] - selected.point[0], extent[1] - selected.point[1]) < 15000) return
    }
    const size = placeSize(feature.get('class'), Number(feature.get('rank')), zoom + (options?.density ?? 0))
    if (size) return placeLabel(name, size + 2 * (options?.size ?? 0), 0, options?.outline)
  }
  if (feature.get('layer') === 'water_name' && zoom >= 10 && name) {
    return new Style({ text: new Text({
      text: String(name), font: 'italic 12px Arial, sans-serif',
      fill: new Fill({ color: '#215d7c' }), stroke: new Stroke({ color: '#fff', width: 3 }),
    }) })
  }
  if (feature.get('layer') !== 'transportation_name' || zoom < 8 || feature.get('subclass') === 'junction') return
  if (!['motorway', 'trunk', 'primary'].includes(feature.get('class'))) return
  const ref = roadNumber(feature.get('network'), String(feature.get('ref') ?? ''))
  if (!ref || !(feature instanceof RenderFeature) || !['LineString', 'MultiLineString'].includes(feature.getType())) return
  // Tile seams and short ramps otherwise repeat the same highway number a few pixels apart.
  const [left, bottom, right, top] = feature.getExtent()
  if (!ref.startsWith('I-') && Math.hypot(right - left, top - bottom) < 90 * resolution) return
  return new Style({
    geometry: routeAnchor(feature),
    text: new Text({
      text: ref, font: 'bold 11px Arial, sans-serif', padding: [3, 5, 3, 5],
      fill: new Fill({ color: 'white' }), backgroundFill: new Fill({ color: '#1d4667' }),
      backgroundStroke: new Stroke({ color: 'white', width: 1.5 }),
    }),
    zIndex: 10,
  })
}
