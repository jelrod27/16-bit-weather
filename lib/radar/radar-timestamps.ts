export interface BuildRadarFramesOptions {
  now?: number
  stepMinutes?: number
  pastMinutes?: number
  pastSteps?: number
}

export interface RadarFrame {
  timestamp: number
  isoTime: string
  epochSeconds: number
  offsetMinutes: number
  isLive: boolean
  isForecast?: boolean
  tilePath?: string
}

export const RADAR_DELAYED_THRESHOLD_MINUTES = 30

export function isRadarForecastFrame(frame: RadarFrame | undefined): boolean {
  if (!frame) return false
  return Boolean(frame.isForecast || frame.offsetMinutes > 0)
}

export function isRadarFrameDelayed(
  frame: RadarFrame | undefined,
  now = Date.now(),
  thresholdMinutes = RADAR_DELAYED_THRESHOLD_MINUTES,
): boolean {
  if (!frame || isRadarForecastFrame(frame)) return false
  if (!Number.isFinite(frame.timestamp) || !Number.isFinite(now)) return false
  return (now - frame.timestamp) / 60000 >= thresholdMinutes
}

export function formatRadarFrameAgeLabel(
  frame: RadarFrame | undefined,
  now = Date.now(),
): string {
  if (!frame) return '—'
  if (!Number.isFinite(frame.timestamp) || !Number.isFinite(now)) return '—'

  if (isRadarForecastFrame(frame)) {
    const rawLeadMinutes = frame.offsetMinutes > 0
      ? frame.offsetMinutes
      : Math.round((frame.timestamp - now) / 60000)
    const leadMinutes = Math.max(1, rawLeadMinutes)
    if (leadMinutes < 60) return `+${leadMinutes}m`
    const hours = Math.floor(leadMinutes / 60)
    const remainder = leadMinutes % 60
    return remainder > 0 ? `+${hours}h ${remainder}m` : `+${hours}h`
  }

  const minutes = Math.max(0, Math.floor((now - frame.timestamp) / 60000))
  if (minutes < 60) return `${minutes}m ago`

  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder > 0 ? `${hours}h ${remainder}m ago` : `${hours}h ago`
}

const DEFAULT_STEP_MINUTES = 5
const DEFAULT_PAST_MINUTES = 240
const MAX_PAST_MINUTES = 12 * 60

export function normalizeRadarStepMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_STEP_MINUTES
  }
  return Math.max(1, Math.round(value))
}

export function normalizeRadarPastMinutes(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return DEFAULT_PAST_MINUTES
  }
  return Math.min(MAX_PAST_MINUTES, Math.round(value))
}

function quantizeTime(ms: number, stepMinutes: number): number {
  const stepMs = stepMinutes * 60 * 1000
  return Math.floor(ms / stepMs) * stepMs
}

export function buildRadarFrames(options: BuildRadarFramesOptions = {}): RadarFrame[] {
  const stepMinutes = normalizeRadarStepMinutes(options.stepMinutes)
  const now = typeof options.now === 'number' && Number.isFinite(options.now)
    ? options.now
    : Date.now()
  const base = quantizeTime(now, stepMinutes)
  const pastSteps = typeof options.pastSteps === 'number' && Number.isFinite(options.pastSteps)
    ? Math.max(0, Math.floor(options.pastSteps))
    : Math.floor(normalizeRadarPastMinutes(options.pastMinutes) / stepMinutes)

  const frames: RadarFrame[] = []
  for (let i = pastSteps; i >= 0; i -= 1) {
    const timestamp = base - i * stepMinutes * 60 * 1000
    frames.push({
      timestamp,
      isoTime: new Date(timestamp).toISOString(),
      epochSeconds: Math.floor(timestamp / 1000),
      offsetMinutes: i === 0 ? 0 : -i * stepMinutes,
      isLive: i === 0,
    })
  }
  return frames
}
