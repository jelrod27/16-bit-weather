import { XMLParser } from 'fast-xml-parser'
import { File } from 'jsfive'
import { createTtlCache } from '@/lib/cache/ttl-cache'
import { FLASH_PILOT, FLASH_WINDOW, flashBand, inFlashBounds, type Flash, type FlashReport } from './flashes'

const ROOT = 'https://noaa-goes19.s3.amazonaws.com/'
const STEP = 20000
// The last-event offsets accepted by decodeGlm extend 5 s before a file
// and up to 1 ms past it. Both adjacent files can contribute to (start, end].
const firstScan = (end: number) => end - FLASH_WINDOW - STEP
// null records a scan with only degraded flashes. An empty array is valid data.
const scans = createTtlCache<Flash[] | null>({ ttlMs: 3 * 3600000, maxEntries: 540 })
const listings = createTtlCache<string[]>({ ttlMs: 20000, maxEntries: 4 })

function prefix(time: number) {
  const date = new Date(time)
  const year = date.getUTCFullYear()
  const day = Math.floor((time - Date.UTC(year, 0, 1)) / 86400000) + 1
  return 'GLM-L2-LCFA/' + year + '/' + String(day).padStart(3, '0') + '/' + date.toISOString().slice(11, 13) + '/'
}

function stamp(time: number) {
  return prefix(time).slice(12).replaceAll('/', '') + new Date(time).toISOString().slice(14, 19).replace(':', '') + '0'
}

export function glmInterval(end: number, keys: string[]): {
  slots: { time: number; key: string }[]
  through: number | null
  status: Exclude<FlashReport['status'], 'partial'>
} {
  const slots = []
  let through: number | null = null
  for (let time = firstScan(end); time <= end; time += STEP) {
    const expected = prefix(time) + 'OR_GLM-L2-LCFA_G19_s' + stamp(time) + '_e' + stamp(time + STEP) + '_c'
    // A reprocessed scan may appear twice. Use only its latest creation.
    const key = keys.filter(k => k.startsWith(expected) && /^\d{14}\.nc$/.test(k.slice(expected.length))).sort().at(-1)
    if (key) {
      through = Math.min(time + STEP, end)
      slots.push({ time, key })
    }
  }
  const expectedCount = (end - firstScan(end)) / STEP + 1
  const status = through == null ? 'missing' : end - through >= 120000 ? 'stale'
    : slots.at(-1)?.time !== end ? 'delayed' : slots.length < expectedCount ? 'missing' : 'complete'
  return { slots, through, status } as const
}

export function decodeGlm(buffer: ArrayBuffer, start: number): Flash[] | null {
  const file = new File(buffer)
  const count = file.get('flash_count').value[0]
  if (!Number.isInteger(count) || count < 0 || count > 65535 ||
    file.get('percent_uncorrectable_L0_errors').value[0] !== 0) throw new Error('Invalid GLM scan')
  const last = file.get('flash_time_offset_of_last_event')
  const { units, scale_factor: scale, add_offset: offset, _Unsigned: unsigned } = last.attrs
  const reference = typeof units === 'string' && units.startsWith('seconds since ')
    ? Date.parse(units.slice(14).replace(' ', 'T') + 'Z') : NaN
  if (reference !== start || unsigned !== 'true' || !Array.isArray(scale) || !Number.isFinite(scale[0]) ||
    !Array.isArray(offset) || !Number.isFinite(offset[0])) throw new Error('Unexpected GLM time encoding')
  const lat = file.get('flash_lat').value
  const lon = file.get('flash_lon').value
  const ids = file.get('flash_id').value
  const flags = file.get('flash_quality_flag').value
  const ticks = last.value
  if (![lat, lon, ids, flags, ticks].every(a => a.length === count)) throw new Error('Incomplete GLM scan')
  const flashes: Flash[] = []
  const seen = new Set<number>()
  for (let i = 0; i < count; i++) {
    if (flags[i] !== 0) continue
    if (!Number.isInteger(ids[i]) || !Number.isInteger(ticks[i]) ||
      !(Math.abs(lat[i]) <= 90 && Math.abs(lon[i]) <= 180)) throw new Error('Invalid GLM record')
    if (seen.has(ids[i])) continue
    seen.add(ids[i])
    // NetCDF stores unsigned offsets in signed int16 fields. A flash can
    // start in an earlier file. Date its centroid by its last event.
    const time = start + Math.round(((ticks[i] & 0xffff) * scale[0] + offset[0]) * 1000)
    if (time < start - 5000 || time > start + STEP + 1) throw new Error('Invalid flash time')
    // Every viewport is clipped to the pilot. Keep all playback times for adjacent frames.
    if (inFlashBounds(lon[i], lat[i], FLASH_PILOT)) flashes.push([time, lon[i], lat[i]])
  }
  // Valid flashes outside the pilot still count toward scan quality.
  return count > 0 && !seen.size ? null : flashes
}

async function read(url: string, limit: number) {
  const response = await fetch(ROOT + url, { signal: AbortSignal.timeout(5000), redirect: 'error', cache: 'no-store' })
  if (!response.ok || Number(response.headers.get('content-length')) > limit) throw new Error('GLM download failed')
  const buffer = await response.arrayBuffer()
  if (!buffer.byteLength || buffer.byteLength > limit) throw new Error('Unexpected GLM response size')
  return buffer
}

async function catalog(folder: string) {
  return listings.load(folder, async () => {
    const xml = await read('?list-type=2&prefix=' + folder, 1000000)
    const parser = new XMLParser({ processEntities: false, isArray: name => name === 'Contents' })
    const result = parser.parse(new TextDecoder().decode(xml)).ListBucketResult
    if (!result || result.IsTruncated) throw new Error('Incomplete GLM listing')
    return (result.Contents ?? []).map((item: { Key: string }) => item.Key)
  })
}

export async function glmReport(end: number, signal: AbortSignal): Promise<FlashReport> {
  const folders = new Set([prefix(firstScan(end)), prefix(end)])
  const keys = (await Promise.all(Array.from(folders, catalog))).flat()
  const { status, through, slots } = glmInterval(end, keys)
  if (status !== 'complete') return { status, through, flashes: [] }
  const flashes: Flash[] = []
  let partial = false
  for (let i = 0; i < slots.length; i += 3) {
    signal.throwIfAborted()
    const group = await Promise.all(slots.slice(i, i + 3).map(({ time, key }) =>
      scans.load(key, async () => decodeGlm(await read(key, 4_000_000), time))))
    for (const batch of group) {
      if (batch === null) {
        partial = true
        continue
      }
      for (const flash of batch) {
        if (flashBand(flash[0], end) !== null) flashes.push(flash)
      }
    }
  }
  return { status: partial ? 'partial' : status, through, flashes }
}
