import { createTtlCache } from '@/lib/cache/ttl-cache'

export type RadarPrecipIntensity = 'none' | 'light' | 'moderate' | 'heavy'
export type RadarPrecipKind = 'none' | 'rain' | 'snow' | 'mixed'

export interface RadarNowcastSlot {
  timestamp: number
  isoTime: string
  offsetMinutes: number
  precipitationMm: number
  rainMm: number
  snowfallCm: number
  intensity: RadarPrecipIntensity
  kind: RadarPrecipKind
}

export interface RadarNowcastSnapshot {
  location: {
    lat: number
    lon: number
  }
  timezone: string | null
  generatedAt: string
  summary: string
  isPrecipitatingNow: boolean
  currentKind: RadarPrecipKind
  currentIntensity: RadarPrecipIntensity
  slots: RadarNowcastSlot[]
}

interface OpenMeteoMinutely15Response {
  timezone?: unknown
  minutely_15?: {
    time?: unknown
    precipitation?: unknown
    rain?: unknown
    snowfall?: unknown
  }
}

const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const NOWCAST_TIMEOUT_MS = 8000
const NOWCAST_CACHE_TTL_MS = 5 * 60 * 1000
const NOWCAST_SLOT_COUNT = 8
const SLOT_MINUTES = 15

// 15-minute precipitation accumulation thresholds (equivalent to 0.2 / 2.5 / 7.5 mm/hr).
const LIGHT_PRECIP_MM = 0.05
const MODERATE_PRECIP_MM = 0.625
const HEAVY_PRECIP_MM = 1.875
const SNOW_TRACE_CM = 0.02

const nowcastCache = createTtlCache<RadarNowcastSnapshot>({
  ttlMs: NOWCAST_CACHE_TTL_MS,
  staleMs: 0,
  maxEntries: 256,
  now: () => Date.now(),
})

function readFiniteNumber(values: unknown, index: number): number {
  if (!Array.isArray(values)) return 0
  const value = values[index]
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

export function classifyPrecipIntensity(precipitationMm15m: number): RadarPrecipIntensity {
  if (!Number.isFinite(precipitationMm15m) || precipitationMm15m < LIGHT_PRECIP_MM) return 'none'
  if (precipitationMm15m >= HEAVY_PRECIP_MM) return 'heavy'
  if (precipitationMm15m >= MODERATE_PRECIP_MM) return 'moderate'
  return 'light'
}

export function classifyPrecipKind(
  precipitationMm15m: number,
  rainMm15m: number,
  snowfallCm15m: number,
): RadarPrecipKind {
  if (precipitationMm15m < LIGHT_PRECIP_MM && snowfallCm15m < SNOW_TRACE_CM) return 'none'
  const hasSnow = snowfallCm15m >= SNOW_TRACE_CM
  const hasRain = rainMm15m >= LIGHT_PRECIP_MM
  if (hasSnow && hasRain) return 'mixed'
  if (hasSnow) return 'snow'
  return 'rain'
}

function formatKindLabel(kind: RadarPrecipKind, intensity: RadarPrecipIntensity): string {
  const noun = kind === 'snow' ? 'snow' : kind === 'mixed' ? 'wintry mix' : 'rain'
  if (intensity === 'heavy') return `Heavy ${noun}`
  if (intensity === 'moderate') return `Moderate ${noun}`
  return `Light ${noun}`
}

function formatDurationMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder > 0 ? `${hours}h ${remainder}m` : `${hours}h`
}

export function summarizeRadarNowcast(slots: RadarNowcastSlot[]): string {
  if (slots.length === 0) return 'Short-range precipitation unavailable'

  const current = slots[0]
  if (current.intensity !== 'none') {
    const label = formatKindLabel(current.kind, current.intensity)
    const dryIndex = slots.findIndex((slot, idx) => idx > 0 && slot.intensity === 'none')
    if (dryIndex > 0) {
      const minutesUntilDry = dryIndex * SLOT_MINUTES
      return `${label} now · easing in ~${formatDurationMinutes(minutesUntilDry)}`
    }
    return `${label} now · continuing next 2h`
  }

  const nextWetIndex = slots.findIndex((slot, idx) => idx > 0 && slot.intensity !== 'none')
  if (nextWetIndex > 0) {
    const nextWet = slots[nextWetIndex]
    const label = formatKindLabel(nextWet.kind, nextWet.intensity)
    const minutesUntilWet = nextWetIndex * SLOT_MINUTES
    return `Dry now · ${label} likely in ~${formatDurationMinutes(minutesUntilWet)}`
  }

  return 'Dry now · No precipitation expected next 2h'
}

export function buildRadarNowcastSnapshot(
  lat: number,
  lon: number,
  payload: unknown,
  nowMs = Date.now(),
): RadarNowcastSnapshot {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Open-Meteo nowcast payload is invalid')
  }

  const data = payload as OpenMeteoMinutely15Response
  const times = data.minutely_15?.time
  if (!Array.isArray(times) || times.length === 0) {
    throw new Error('Open-Meteo nowcast payload missing minutely_15 times')
  }

  const timezone = typeof data.timezone === 'string' && data.timezone.trim().length > 0
    ? data.timezone.trim()
    : null

  const allSlots: RadarNowcastSlot[] = []
  for (let i = 0; i < times.length; i += 1) {
    const rawTime = times[i]
    const epochMs = typeof rawTime === 'number' && Number.isFinite(rawTime)
      ? rawTime * 1000
      : typeof rawTime === 'string'
        ? Date.parse(rawTime)
        : Number.NaN
    if (!Number.isFinite(epochMs)) continue

    const precipitationMm = readFiniteNumber(data.minutely_15?.precipitation, i)
    const rainMm = readFiniteNumber(data.minutely_15?.rain, i)
    const snowfallCm = readFiniteNumber(data.minutely_15?.snowfall, i)
    const intensity = classifyPrecipIntensity(precipitationMm)
    const kind = classifyPrecipKind(precipitationMm, rainMm, snowfallCm)

    allSlots.push({
      timestamp: epochMs,
      isoTime: new Date(epochMs).toISOString(),
      offsetMinutes: 0,
      precipitationMm,
      rainMm,
      snowfallCm,
      intensity,
      kind,
    })
  }

  if (allSlots.length === 0) {
    throw new Error('Open-Meteo nowcast payload contained no valid timestamps')
  }

  // Anchor to the bucket covering `nowMs` (within the past 15 minutes) or the first slot.
  const floorMs = nowMs - SLOT_MINUTES * 60 * 1000
  let startIndex = allSlots.findIndex((slot) => slot.timestamp > floorMs)
  if (startIndex < 0) startIndex = 0

  const windowSlots = allSlots
    .slice(startIndex, startIndex + NOWCAST_SLOT_COUNT)
    .map((slot, index) => ({
      ...slot,
      offsetMinutes: index * SLOT_MINUTES,
    }))

  const current = windowSlots[0]

  return {
    location: { lat, lon },
    timezone,
    generatedAt: new Date(nowMs).toISOString(),
    summary: summarizeRadarNowcast(windowSlots),
    isPrecipitatingNow: current.intensity !== 'none',
    currentKind: current.kind,
    currentIntensity: current.intensity,
    slots: windowSlots,
  }
}

async function requestRadarNowcast(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch,
): Promise<RadarNowcastSnapshot> {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    minutely_15: 'precipitation,rain,snowfall',
    forecast_minutely_15: '12',
    timezone: 'auto',
    timeformat: 'unixtime',
  })

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), NOWCAST_TIMEOUT_MS)

  try {
    const response = await fetchImpl(`${OPEN_METEO_FORECAST_URL}?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })

    if (!response.ok) {
      throw new Error(`Open-Meteo nowcast request failed: ${response.status}`)
    }

    const payload = await response.json()
    return buildRadarNowcastSnapshot(lat, lon, payload)
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchRadarNowcast(
  lat: number,
  lon: number,
  fetchImpl?: typeof fetch,
): Promise<RadarNowcastSnapshot> {
  if (fetchImpl) {
    return requestRadarNowcast(lat, lon, fetchImpl)
  }

  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`
  return nowcastCache.load(key, () => requestRadarNowcast(lat, lon, fetch))
}

export function clearRadarNowcastCache(): void {
  nowcastCache.clear()
}
