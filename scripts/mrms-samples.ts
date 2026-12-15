import { observationAt } from '../lib/radar/observation-time'

interface Distribution {
  n: number
  median: number | null
  p95: number | null
}

interface Poll {
  started: number
  completed: number
  latest: number
}

export function matchFrames(frames: { time: number; path: string }[], times: number[]): {
  time: number; path: string; mrms: number | null; offsetSeconds: number | null
}[] {
  return frames.map(frame => {
    const time = frame.time * 1000
    const mrms = observationAt(times, time, 5)
    return { time, path: frame.path, mrms, offsetSeconds: mrms == null ? null : (time - mrms) / 1000 }
  })
}

export function distribution(values: number[]): Distribution {
  const sorted = [...values].sort((a, b) => a - b)
  const percentile = (q: number) => sorted[Math.ceil(sorted.length * q) - 1] ?? null
  return { n: sorted.length, median: percentile(0.5), p95: percentile(0.95) }
}

export function cadenceSeconds(times: number[]): Distribution {
  return distribution(times.slice(1).map((t, i) => (t - times[i]) / 1000))
}

// A newly advertised observation became visible somewhere between these two
// successful polls. Never infer publication time from the timestamp alone.
export function publicationBounds(previous: Poll, current: Poll): {
  latest: number; minMs: number; maxMs: number
} | null {
  const { latest, completed } = current
  if (latest <= previous.latest || latest > completed || current.started < previous.completed) return null
  return { latest, minMs: Math.max(0, previous.started - latest), maxMs: completed - latest }
}
