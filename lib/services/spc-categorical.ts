import { z } from 'zod'
import { RISK_ORDER } from './spc-outlook-service'
import type { SPCForecast, SPCOutlookDay, SPCOutlookFeatureProperties, SPCOutlookGeoJSON } from './spc-outlook-service'

const DAY = 86_400_000
// A product issued on its UTC cycle date can end at most 36 hours later
// after accounting for the forecast day offset. Allow overnight Day 1 updates.
const MAX_CYCLE = 1.5 * DAY
const iso = z.iso.datetime({ offset: true })
const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const ring = z.array(position).min(4).refine(points => {
  const last = points.at(-1)
  return last && points[0][0] === last[0] && points[0][1] === last[1] &&
    points.reduce((area, [x, y], i) => i ? area + points[i - 1][0] * y - points[i - 1][1] * x : area, 0) !== 0
})
const polygon = z.array(ring).min(1)
const geometry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: polygon }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygon).min(1) }),
])

function timestamp(props: SPCOutlookFeatureProperties, field: 'ISSUE' | 'VALID' | 'EXPIRE'): number {
  const compact = props[field]
  const full = props[`${field}_ISO`]
  const raw = typeof compact === 'string' && compact.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3T$4:$5:00Z')
  if (compact && (!raw || !iso.safeParse(raw).success)) return NaN
  if (full && (!iso.safeParse(full).success || (raw && Date.parse(full) !== Date.parse(raw)))) return NaN
  return Date.parse(full || raw || '')
}

/** Reject the whole day if any missing area could lower its national or local category. */
export function categoricalForecast(data: SPCOutlookGeoJSON, day: SPCOutlookDay, now: number): SPCForecast | null {
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) return null
  const first = data.features[0]?.properties
  if (!first) return null
  const issued = timestamp(first, 'ISSUE')
  const valid = timestamp(first, 'VALID')
  const expires = timestamp(first, 'EXPIRE')
  // Days 2 and 3 are full 12Z–12Z periods. Day 1 can be updated mid-period.
  // Never keep yesterday's Day 2 in that slot once its forecast window begins.
  const displayUntil = expires - (day - 1) * DAY
  if (!(issued <= now && now < displayUntil && displayUntil - issued <= MAX_CYCLE &&
    issued < expires && valid < expires && expires % DAY === DAY / 2 &&
    (day === 1 ? expires - valid <= DAY : expires - valid === DAY))) return null

  for (const feature of data.features) {
    const props = feature?.properties
    if (feature?.type !== 'Feature' || typeof props?.LABEL !== 'string' || timestamp(props, 'ISSUE') !== issued ||
      timestamp(props, 'VALID') !== valid || timestamp(props, 'EXPIRE') !== expires) return null
    const shape = feature.geometry
    if (shape?.type === 'GeometryCollection') {
      // An explicit provider statement is the only valid empty categorical result.
      if (data.features.length !== 1 || !Array.isArray(shape.geometries) || shape.geometries.length ||
        props.DN !== 0 || !/^no (?:thunderstorms?|tstms?)(?: (?:forecast|expected))?$/i.test(props.LABEL)) return null
    } else if (!Object.hasOwn(RISK_ORDER, props.LABEL) || !geometry.safeParse(shape).success) return null
  }

  return {
    version: 1, provider: 'SPC', scope: 'CONUS', day, complete: true,
    issued: new Date(issued).toISOString(), valid: new Date(valid).toISOString(),
    expires: new Date(expires).toISOString(), displayUntil: new Date(displayUntil).toISOString(),
  }
}
