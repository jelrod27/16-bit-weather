import { compareWarningImportance } from './priority'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

export const INTERVAL = 300_000
export const MAX_ALERT_AGE_MS = 180_000

export function isCurrentAlertTime(timestamp: string | null | undefined, now: number): boolean {
  const age = now - Date.parse(timestamp ?? '')
  return age >= -60_000 && age <= MAX_ALERT_AGE_MS
}

export const ACTIVITY_VERSION = 1
export const PRODUCT_TYPES = ['warning', 'watch', 'advisory', 'other'] as const
type Product = typeof PRODUCT_TYPES[number]
export interface ActivityDriver {
  key: string
  label: string
  detail: string
  ids: string[]
}
export interface ActivitySnapshot {
  id: string
  version: number
  sourceAt: string
  publishedAt: string
  complete: boolean
  segments: number
  unresolved: number
  missingZones: number
  counts: Record<Product, number>
  drivers: ActivityDriver[]
  marine: number
}

const LAND = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' '))
const MARINE = /^(AM|AN|GM|LC|LE|LH|LM|LO|LS|PH|PK|PM|PS|PZ|SL)Z\d{3}$/
const VERIFIED = /^[A-Z0-9]{4}\.[A-Z]{2}\.[A-Z]\.\d{4}\.\d{4}$/

export function isVerifiedEvent(id: string): boolean {
  return VERIFIED.test(id)
}

function product(event: string): Product {
  if (/warning$/i.test(event)) return 'warning'
  if (/watch$/i.test(event)) return 'watch'
  if (/advisory$/i.test(event)) return 'advisory'
  return 'other'
}
function landCode(zone: string): boolean {
  return /^[A-Z]{2}[CZ]\d{3}$/.test(zone) && LAND.has(zone.slice(0, 2))
}

export function family(a: NWSAlertDetail): string {
  const name = a.event
  if (/marine|gale|hazardous seas|small craft|freezing spray|brisk wind|low water|^storm (watch|warning)/i.test(name)
    || (a.ugc?.length && a.ugc.every(z => MARINE.test(z)))) return 'Marine'
  if (/tornado/i.test(name)) return 'Tornado'
  if (/severe thunderstorm/i.test(name)) return 'Severe thunderstorm'
  if (/flash flood/i.test(name)) return 'Flash flood'
  if (/flood/i.test(name)) return 'Flood'
  if (/winter|snow|ice storm|blizzard|freezing rain|avalanche/i.test(name)) return 'Winter'
  if (/hurricane|tropical|storm surge|typhoon/i.test(name)) return 'Tropical'
  if (/heat|cold|freeze|frost|wind chill/i.test(name)) return 'Heat and cold'
  if (/wind/i.test(name)) return 'Wind'
  if (/red flag|fire weather/i.test(name)) return 'Fire weather'
  return 'Other'
}

export function aggregateActivity(alerts: NWSAlertDetail[]) {
  const counts = { warning: 0, watch: 0, advisory: 0, other: 0 }
  const groups = new Map<string, NWSAlertDetail[]>()
  const families = new Map<string, { states: Set<string>; zones: Set<string>; events: Set<string>; alerts: NWSAlertDetail[] }>()
  let unresolved = 0
  let missingZones = 0
  for (const row of alerts) {
    if (!isVerifiedEvent(row.warningEventId)) { unresolved++; continue }
    const id = row.warningEventId
    const group = groups.get(id) ?? []
    if (!group.length) counts[product(row.event)]++
    group.push(row)
    groups.set(id, group)
    const name = family(row)
    const f = families.get(name) ?? { states: new Set<string>(), zones: new Set<string>(), events: new Set<string>(), alerts: [] as NWSAlertDetail[] }
    f.events.add(id)
    f.alerts.push(row)
    if (!row.ugc?.length || row.ugc.some(z => !landCode(z) && !MARINE.test(z))) missingZones++
    for (const z of row.ugc ?? []) {
      if (landCode(z) && name !== 'Marine') {
        f.states.add(z.slice(0, 2))
        f.zones.add(z)
      }
    }
    families.set(name, f)
  }

  const ranked = [...groups.values()].flat().sort((a, b) =>
    PRODUCT_TYPES.indexOf(product(a.event)) - PRODUCT_TYPES.indexOf(product(b.event)) ||
    compareWarningImportance(a, b) || a.id.localeCompare(b.id))
  const drivers: ActivityDriver[] = []
  const lead = ranked[0]
  if (lead) {
    const segments = groups.get(lead.warningEventId)!
    drivers.push({ key: lead.warningEventId, label: lead.event, detail: lead.areaDesc, ids: segments.map(a => a.id) })
    const second = [...families].filter(([name, f]) =>
      name !== family(lead) && name !== 'Other' && f.states.size > 0)
      .sort(([a, x], [b, y]) => y.states.size - x.states.size || y.events.size - x.events.size || a.localeCompare(b))[0]
    if (second) {
      const [name, f] = second
      const regions = [...f.states].sort()
      drivers.push({ key: name, label: name + ' alerts',
        detail: regions.length > 4 ? 'Parts of ' + regions.length + ' states or territories' : 'Parts of ' + regions.join(', '),
        ids: f.alerts.map(a => a.id) })
    }
  }
  const byFamily = Object.fromEntries([...families].map(([name, f]) =>
    [name, { events: f.events.size, landZones: f.zones.size }]))
  const warnings = [...groups].filter(([, rows]) => product(rows[0].event) === 'warning')
  return { counts, drivers, unresolved, missingZones, byFamily, warnings, marine: families.get('Marine')?.events.size ?? 0 }
}

export function activityStatus(snapshot: ActivitySnapshot | undefined, now: number): 'current' | 'delayed' | 'unavailable' {
  if (!snapshot?.complete || snapshot.version !== ACTIVITY_VERSION) return 'unavailable'
  const times = [snapshot.publishedAt, snapshot.sourceAt]
  if (times.every(time => isCurrentAlertTime(time, now))) return 'current'
  const ages = times.map(time => now - Date.parse(time))
  return ages.every(age => age >= -60_000 && age <= 600_000) ? 'delayed' : 'unavailable'
}

export interface HistoryRow {
  bucket: string
  warnings: number
  members?: Record<string, string>
}

export function summarizeHistory(rows: HistoryRow[], now: number) {
  const samples = new Map(rows.map(row => [Date.parse(row.bucket), row]))
  const end = Math.max(...samples.keys())
  if (!Number.isFinite(end) || end > now || now - end > 10 * 60_000) return null
  const start = Math.max(end - 288 * INTERVAL, Math.min(...samples.keys()))
  const trace = Array.from({ length: Math.floor((end - start) / INTERVAL) + 1 }, (_, i) => {
    const at = start + i * INTERVAL
    return { at, value: samples.get(at)?.warnings ?? null }
  })
  const covers = (n: number) => trace.length > n && trace.slice(-n - 1).every(p => p.value !== null)
  const hour = trace.slice(-13).map(p => samples.get(p.at)?.members)
  const previous = hour[0]
  const current = hour.at(-1)
  // These are observations, never claims that NWS issued or cancelled a product.
  let changes = null
  if (covers(12) && previous && current && hour.every(Boolean)) {
    const first = new Set<string>(), dropped = new Set<string>(), changed = new Set<string>()
    for (let i = 1; i < hour.length; i++) {
      const a = hour[i - 1]!, b = hour[i]!
      for (const id of Object.keys(b)) {
        if (!(id in a)) first.add(id)
        else if (b[id] !== a[id]) changed.add(id)
      }
      for (const id of Object.keys(a)) if (!(id in b)) dropped.add(id)
    }
    changes = { first: first.size, dropped: dropped.size, changed: changed.size }
  }
  return { trace, end, changes, halfHour: covers(6) ? trace.at(-7)!.value : null,
    hour: covers(12) ? trace.at(-13)!.value : null,
    high: covers(288) ? trace.reduce((x, y) => x.value! >= y.value! ? x : y) : null }
}
export type ActivityHistory = NonNullable<ReturnType<typeof summarizeHistory>>
