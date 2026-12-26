export const FLASH_WINDOW = 5 * 60000
export const FLASH_BANDS = [
  { label: 'Under 1 min', color: '#fff280', radius: 4 },
  { label: '1–3 min', color: '#ff9f43', radius: 3 },
  { label: '3–5 min', color: '#b6a2ff', radius: 2 },
]

export type Bounds = [west: number, south: number, east: number, north: number]
export const FLASH_PILOT: Bounds = [-125, 24, -66, 50]
export type Flash = [time: number, longitude: number, latitude: number]
export interface FlashReport {
  status: 'complete' | 'partial' | 'missing' | 'delayed' | 'stale'
  through: number | null
  flashes: Flash[]
}

// A regional pilot. Do not imply that every point in the satellite disk has
// uniform detection efficiency. Clip requests even for a world-sized view.
export function flashBounds(extent: number[]): Bounds | null {
  if (extent.length !== 4 || !extent.every(Number.isFinite)) return null
  const [w, s, e, n] = extent
  const [west, south, east, north] = FLASH_PILOT
  const bounds: Bounds = [Math.max(west, w), Math.max(south, s), Math.min(east, e), Math.min(north, n)]
  return bounds[0] < bounds[2] && bounds[1] < bounds[3] ? bounds : null
}

// OpenLayers can center a repeated copy of the world. A wide view can
// include two disjoint parts of the pilot on opposite sides of the screen.
export function flashViewport(extent: number[]): Bounds[] {
  if (extent.length !== 4 || !extent.every(Number.isFinite)) return []
  const [w, s, e, n] = extent
  const width = e - w
  if (width <= 0) return []
  const west = w - Math.floor((w + 180) / 360) * 360
  const east = west + width
  const parts = width >= 360 ? [[-180, s, 180, n]]
    : east <= 180 ? [[west, s, east, n]] : [[west, s, 180, n], [-180, s, east - 360, n]]
  return parts.map(flashBounds).filter((part): part is Bounds => part !== null)
}

export function flashBand(time: number, frame: number): number | null {
  const age = frame - time
  if (!Number.isFinite(age) || age < 0 || age >= FLASH_WINDOW) return null
  return age < 60000 ? 0 : age < 180000 ? 1 : 2
}

export function inFlashBounds(lon: number, lat: number, [w, s, e, n]: Bounds): boolean {
  return lon >= w && lon <= e && lat >= s && lat <= n
}

export function visibleFlashes(flashes: Flash[], frame: number, bounds: Bounds): Flash[] {
  return flashes.filter(([time, lon, lat]) =>
    flashBand(time, frame) !== null && inFlashBounds(lon, lat, bounds))
}

export function flashMessage(report: FlashReport): string {
  const time = report.through == null ? '' : new Date(report.through).toISOString().slice(11, 19) + ' UTC'
  if (report.status === 'missing') return 'Incomplete interval · flashes hidden'
  if (report.status === 'stale') return 'Stale data' + (time ? ' · last scan ' + time : '')
  if (report.status === 'delayed') return 'Waiting for scans' + (time ? ' · through ' + time : '')
  if (!time) return 'Feed unavailable'
  const count = report.flashes.length
  if (report.status === 'partial') {
    const detected = count ? ' · ' + count + (count === 1 ? ' flash' : ' flashes') : ''
    return 'Partial data · low-quality scan omitted' + detected + ' · 5 min to ' + time
  }
  return (count ? count + (count === 1 ? ' flash' : ' flashes') : 'No flashes detected in view') + ' · 5 min to ' + time
}
