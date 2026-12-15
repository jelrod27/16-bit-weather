import { z } from 'zod'
import { isInConus, pointInGeoJsonGeometry } from '@/lib/geo/point-in-polygon'

export const RAIN_RISKS = [
  { label: 'Outside outlined areas', color: '#64748b' },
  { label: 'Marginal ≥5%', color: '#38a800' },
  { label: 'Slight ≥15%', color: '#fffe00' },
  { label: 'Moderate ≥40%', color: '#f50000' },
  { label: 'High ≥70%', color: '#ff69c5' },
]

const ring = z.array(z.array(z.number()).min(2)).min(4)
const polygon = z.array(ring).min(1)
const validity = z.object({
  PRODUCT: z.string(), ISSUE_TIME: z.string(), START_TIME: z.string(), END_TIME: z.string(),
})
const outline = z.object({
  type: z.literal('Feature'),
  properties: validity.extend({ dn: z.number().int().min(1).max(4) }),
  geometry: z.discriminatedUnion('type', [
    z.object({ type: z.literal('Polygon'), coordinates: polygon }),
    z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygon).min(1) }),
  ]),
})
// This point carries the forecast period only. Never draw it as a hazard.
const noAreas = z.object({
  type: z.literal('Feature'),
  properties: validity.extend({ dn: z.literal(0), OUTLOOK: z.literal('None Expected') }),
  geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
})
const product = z.object({
  type: z.literal('FeatureCollection'),
  exceededTransferLimit: z.literal(false).optional(),
  features: z.union([z.array(outline).min(1), z.tuple([noAreas])]),
})

export interface RainfallOutlook {
  day: number
  issued: number
  start: number
  end: number
  experimental: boolean
  features: z.infer<typeof outline>[]
}

function utc(value: string): number {
  const iso = value.trim().replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5')
    .replace(' ', 'T').replace(/\s*UTC$/i, 'Z')
  return Date.parse(/Z$|[+-]\d\d:\d\d$/i.test(iso) ? iso : iso + 'Z')
}

export function readRainfallOutlook(raw: unknown, day: number): RainfallOutlook {
  const { features } = product.parse(raw)
  const first = features[0].properties
  const issued = utc(first.ISSUE_TIME)
  const start = utc(first.START_TIME)
  const end = utc(first.END_TIME)
  if (!first.PRODUCT.startsWith('Day ' + day + ' ') ||
    ![issued, start, end].every(Number.isFinite) || start >= end || issued >= end ||
    features.some(({ properties: p }) => p.PRODUCT !== first.PRODUCT ||
      utc(p.ISSUE_TIME) !== issued || utc(p.START_TIME) !== start || utc(p.END_TIME) !== end)) {
    throw new Error('Inconsistent WPC validity period')
  }
  const areas = features.filter((item): item is z.infer<typeof outline> => item.geometry.type !== 'Point')
  return { day, issued, start, end, experimental: /experimental/i.test(first.PRODUCT),
    features: areas.sort((a, b) => a.properties.dn - b.properties.dn) }
}

export function rainfallAtPoint(data: RainfallOutlook, lat: number, lon: number, now: number): string {
  if (data.end <= now) return 'Outlook expired'
  if (!isInConus(lat, lon)) return 'Outside WPC coverage'
  if (!data.features.length) return 'No excessive rainfall areas outlined'
  const rank = data.features.reduce((best, item) =>
    pointInGeoJsonGeometry([lon, lat], item.geometry) ? Math.max(best, item.properties.dn) : best, 0)
  return RAIN_RISKS[rank].label
}
