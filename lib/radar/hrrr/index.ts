import { createTtlCache } from '@/lib/cache/ttl-cache'
import { withHrrrTransportRetry } from './transport'
import type { RadarFrame } from '@/lib/radar/radar-timestamps'

export const IEM_HRRR_METADATA_URL = 'https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refp_0000.json'
export const IEM_HRRR_TILE_SIZE = 256
export const IEM_HRRR_MAX_NATIVE_ZOOM = 12
export const IEM_HRRR_STEP_MINUTES = 15
export const IEM_HRRR_MAX_FORECAST_MINUTES = 18 * 60
export const IEM_HRRR_DEFAULT_FRAME_COUNT = 12
export const IEM_HRRR_ATTRIBUTION = 'NOAA HRRR via IEM'

const HRRR_TIMEOUT_MS = 5000
const HRRR_CACHE_TTL_MS = 5 * 60 * 1000
const HRRR_CACHE_KEY = 'iem-hrrr-run'
const MIN_FUTURE_LEAD_MINUTES = 10

export interface HrrrRunMetadata {
  modelInitUtc: string
  initStamp: string
}

interface RawIemHrrrMetadata {
  model_init_utc?: unknown
}

const hrrrRunCache = createTtlCache<HrrrRunMetadata>({
  ttlMs: HRRR_CACHE_TTL_MS,
  // Allow two missed refreshes without moving the run's original initialization time.
  staleMs: 2 * HRRR_CACHE_TTL_MS,
  maxEntries: 1,
  now: () => Date.now(),
})

/**
 * IEM delivered CONUS HRRR raster footprint (ends near 50°N / -126°W to -66°W).
 * Covers lower-48 US and nearby southern Canada (e.g. Toronto, Vancouver) while
 * excluding Calgary (~51°N), Alaska, and Hawaii so they fall back to observed radar.
 */
export function isHrrrConusCoverage(latitude: number, longitude: number): boolean {
  return latitude >= 21.5 && latitude <= 49.9 && longitude >= -126 && longitude <= -66
}

export function formatHrrrInitStamp(date: Date): string {
  const yyyy = String(date.getUTCFullYear()).padStart(4, '0')
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(date.getUTCDate()).padStart(2, '0')
  const hh = String(date.getUTCHours()).padStart(2, '0')
  const min = String(date.getUTCMinutes()).padStart(2, '0')
  return `${yyyy}${mm}${dd}${hh}${min}`
}

export function normalizeHrrrRunMetadata(payload: unknown): HrrrRunMetadata | null {
  if (!payload || typeof payload !== 'object') return null
  const raw = payload as RawIemHrrrMetadata
  if (typeof raw.model_init_utc !== 'string' || raw.model_init_utc.trim() === '') return null

  const parsedMs = Date.parse(raw.model_init_utc)
  if (!Number.isFinite(parsedMs)) return null

  const initDate = new Date(parsedMs)
  return {
    modelInitUtc: initDate.toISOString(),
    initStamp: formatHrrrInitStamp(initDate),
  }
}

export function isIemHrrrTilePath(tilePath: string | undefined): boolean {
  return typeof tilePath === 'string' && tilePath.startsWith('/iem/hrrr::')
}

export function buildIemHrrrTileTemplate(
  tilePath: string,
  options?: { snow?: boolean },
): string {
  const normalized = tilePath.replace(/^\//, '')
  const adjusted = options?.snow === false
    ? normalized.replace(/^iem\/hrrr::REFP-/, 'iem/hrrr::REFD-')
    : normalized
  return `/api/radar/tile/${adjusted}/{z}/{x}/{y}.png`
}

export function buildHrrrForecastFrames(
  run: HrrrRunMetadata,
  latestObservedMs: number,
  maxFrames = IEM_HRRR_DEFAULT_FRAME_COUNT,
): RadarFrame[] {
  const initMs = Date.parse(run.modelInitUtc)
  if (!Number.isFinite(initMs) || !Number.isFinite(latestObservedMs) || maxFrames <= 0) {
    return []
  }

  const minTargetMs = latestObservedMs + MIN_FUTURE_LEAD_MINUTES * 60_000
  const rawFirstMinute = Math.ceil((minTargetMs - initMs) / (IEM_HRRR_STEP_MINUTES * 60_000)) * IEM_HRRR_STEP_MINUTES
  const firstMinute = Math.max(IEM_HRRR_STEP_MINUTES, rawFirstMinute)

  const frames: RadarFrame[] = []
  for (let i = 0; i < maxFrames; i += 1) {
    const forecastMinute = firstMinute + i * IEM_HRRR_STEP_MINUTES
    if (forecastMinute > IEM_HRRR_MAX_FORECAST_MINUTES) break

    const timestamp = initMs + forecastMinute * 60_000
    const offsetMinutes = Math.round((timestamp - latestObservedMs) / 60_000)
    if (offsetMinutes <= 0) continue

    const fCode = String(forecastMinute).padStart(4, '0')
    frames.push({
      timestamp,
      isoTime: new Date(timestamp).toISOString(),
      epochSeconds: Math.floor(timestamp / 1000),
      offsetMinutes,
      isLive: false,
      isForecast: true,
      tilePath: `/iem/hrrr::REFP-F${fCode}-${run.initStamp}`,
    })
  }

  return frames
}

async function requestHrrrRunMetadata(fetchImpl: typeof fetch, timeoutMs: number): Promise<HrrrRunMetadata | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetchImpl(IEM_HRRR_METADATA_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!response.ok) return null
    const payload = await response.json()
    return normalizeHrrrRunMetadata(payload)
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchHrrrRunMetadataSafe(
  fetchImpl?: typeof fetch,
): Promise<HrrrRunMetadata | null> {
  const request = (ms: number) => requestHrrrRunMetadata(fetchImpl ?? globalThis.fetch, ms)
  if (fetchImpl) return withHrrrTransportRetry(HRRR_TIMEOUT_MS, request).catch(() => null)

  try {
    return await hrrrRunCache.load(HRRR_CACHE_KEY, async () => {
      const run = hrrrRunCache.getStale(HRRR_CACHE_KEY)
        ? await request(HRRR_TIMEOUT_MS)
        : await withHrrrTransportRetry(HRRR_TIMEOUT_MS, request)
      if (!run) throw new Error('HRRR model run unavailable')
      return run
    })
  } catch {
    // Returning outside load() prevents a failed refresh from extending the TTL.
    return hrrrRunCache.getStale(HRRR_CACHE_KEY) ?? null
  }
}
