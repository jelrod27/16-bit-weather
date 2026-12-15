interface WarningTimes {
  effective?: unknown
  sent?: unknown
  ends?: unknown
  expires?: unknown
  messageType?: unknown
  vtecAction?: unknown
}

function time(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN
}

// The live feed decides which revisions still exist. Playback can only narrow that set.
export function warningFrameMessage(alert: WarningTimes, frameMs: number, nowMs: number): string | null {
  const end = Math.min(...[time(alert.ends), time(alert.expires)].filter(Number.isFinite))
  const start = time(alert.effective || alert.sent)
  if (String(alert.messageType).toLowerCase() === 'cancel' || ['CAN', 'EXP', 'UPG'].includes(String(alert.vtecAction)) || end <= nowMs) {
    return 'This warning is no longer active.'
  }
  if (![frameMs, start, end].every(Number.isFinite) || start >= end) return 'Warning timing unavailable.'
  if (frameMs < start || nowMs < start) return 'This frame precedes the warning.'
  if (frameMs >= end) return 'This frame is past the warning’s expiration.'
  return null
}
