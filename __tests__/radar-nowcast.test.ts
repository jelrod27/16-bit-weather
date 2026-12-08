import {
  buildRadarNowcastSnapshot,
  classifyPrecipIntensity,
  classifyPrecipKind,
  summarizeRadarNowcast,
} from '@/lib/radar/radar-nowcast'

function makeOpenMeteoPayload(precip: number[], options?: { snow?: number[]; timezone?: string }) {
  const baseSec = Math.floor(Date.UTC(2026, 11, 8, 22, 15, 0) / 1000)
  return {
    timezone: options?.timezone ?? 'America/Los_Angeles',
    minutely_15: {
      time: precip.map((_, idx) => baseSec + idx * 900),
      precipitation: precip,
      rain: options?.snow ? precip.map(() => 0) : precip,
      snowfall: options?.snow ?? precip.map(() => 0),
    },
  }
}

describe('radar 15-minute precipitation nowcast', () => {
  const nowMs = Date.UTC(2026, 11, 8, 22, 20, 0)

  it('classifies precipitation intensity and kind from 15-minute totals', () => {
    expect(classifyPrecipIntensity(0)).toBe('none')
    expect(classifyPrecipIntensity(0.04)).toBe('none')
    expect(classifyPrecipIntensity(0.1)).toBe('light')
    expect(classifyPrecipIntensity(0.8)).toBe('moderate')
    expect(classifyPrecipIntensity(2.2)).toBe('heavy')

    expect(classifyPrecipKind(0, 0, 0)).toBe('none')
    expect(classifyPrecipKind(0.2, 0.2, 0)).toBe('rain')
    expect(classifyPrecipKind(0.2, 0, 0.3)).toBe('snow')
    expect(classifyPrecipKind(0.3, 0.2, 0.2)).toBe('mixed')
  })

  it('summarizes dry conditions for the next 2 hours', () => {
    const snapshot = buildRadarNowcastSnapshot(
      37.7749,
      -122.4194,
      makeOpenMeteoPayload([0, 0, 0, 0, 0, 0, 0, 0, 0]),
      nowMs,
    )

    expect(snapshot.timezone).toBe('America/Los_Angeles')
    expect(snapshot.isPrecipitatingNow).toBe(false)
    expect(snapshot.slots).toHaveLength(8)
    expect(snapshot.summary).toBe('Dry now · No precipitation expected next 2h')
  })

  it('announces upcoming rain with lead time when currently dry', () => {
    const snapshot = buildRadarNowcastSnapshot(
      37.7749,
      -122.4194,
      makeOpenMeteoPayload([0, 0, 0, 0.4, 0.9, 0.2, 0, 0]),
      nowMs,
    )

    expect(snapshot.isPrecipitatingNow).toBe(false)
    expect(snapshot.summary).toBe('Dry now · Light rain likely in ~45m')
  })

  it('announces active rain and when it is expected to ease', () => {
    const snapshot = buildRadarNowcastSnapshot(
      47.6062,
      -122.3321,
      makeOpenMeteoPayload([0.9, 0.5, 0, 0, 0, 0, 0, 0]),
      nowMs,
    )

    expect(snapshot.isPrecipitatingNow).toBe(true)
    expect(snapshot.currentIntensity).toBe('moderate')
    expect(snapshot.summary).toBe('Moderate rain now · easing in ~30m')
  })

  it('announces continuing snowfall across the full 2-hour window', () => {
    const snapshot = buildRadarNowcastSnapshot(
      39.7392,
      -104.9903,
      makeOpenMeteoPayload([0.3, 0.4, 0.5, 0.4, 0.3, 0.2, 0.2, 0.2], {
        snow: [0.4, 0.5, 0.6, 0.5, 0.4, 0.3, 0.3, 0.3],
        timezone: 'America/Denver',
      }),
      nowMs,
    )

    expect(snapshot.isPrecipitatingNow).toBe(true)
    expect(snapshot.currentKind).toBe('snow')
    expect(snapshot.summary).toBe('Light snow now · continuing next 2h')
  })

  it('handles empty slots and invalid payloads safely', () => {
    expect(summarizeRadarNowcast([])).toBe('Short-range precipitation unavailable')
    expect(() => buildRadarNowcastSnapshot(0, 0, null, nowMs)).toThrow()
    expect(() => buildRadarNowcastSnapshot(0, 0, { minutely_15: { time: [] } }, nowMs)).toThrow()
  })
})
