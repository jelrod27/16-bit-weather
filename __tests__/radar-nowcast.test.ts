import { act, renderHook } from '@testing-library/react'
import { MANIFEST_REFRESH_MS } from '@/components/radar-v2/radar-constants'
import { MAX_NOWCAST_AGE_MS, useRadarNowcast } from '@/hooks/useRadarNowcast'
import {
  buildRadarNowcastSnapshot,
  classifyPrecipIntensity,
  classifyPrecipKind,
  fetchRadarNowcast,
  summarizeRadarNowcast,
} from '@/lib/radar/radar-nowcast'

function makeOpenMeteoPayload(
  precip: Array<number | null>,
  options?: { snow?: Array<number | null>; rain?: Array<number | null>; timezone?: string; startIso?: string },
) {
  const baseSec = Math.floor(Date.parse(options?.startIso ?? '2026-12-08T22:15:00Z') / 1000)
  return {
    timezone: options?.timezone ?? 'America/Los_Angeles',
    minutely_15: {
      time: precip.map((_, idx) => baseSec + idx * 900),
      precipitation: precip,
      rain: options?.rain ?? (options?.snow ? precip.map(() => 0) : precip),
      snowfall: options?.snow ?? precip.map(() => 0),
    },
  }
}

describe('radar 15-minute precipitation nowcast', () => {
  // 22:20 UTC falls inside the 22:15-22:30 accumulation interval (stamped 22:30).
  const nowMs = Date.UTC(2026, 11, 8, 22, 20, 0)

  it('classifies precipitation intensity and kind from 15-minute totals and preserves unavailable values', () => {
    expect(classifyPrecipIntensity(null)).toBe('unavailable')
    expect(classifyPrecipIntensity(0)).toBe('none')
    expect(classifyPrecipIntensity(0.04)).toBe('none')
    expect(classifyPrecipIntensity(0.1)).toBe('light')
    expect(classifyPrecipIntensity(0.8)).toBe('moderate')
    expect(classifyPrecipIntensity(2.2)).toBe('heavy')

    expect(classifyPrecipKind(null, 0, 0)).toBe('unavailable')
    expect(classifyPrecipKind(0, 0, 0)).toBe('none')
    expect(classifyPrecipKind(0.2, 0.2, 0)).toBe('rain')
    expect(classifyPrecipKind(0.2, 0, 0.3)).toBe('snow')
    expect(classifyPrecipKind(0.3, 0.2, 0.2)).toBe('mixed')
  })

  it('anchors the now slot at 22:20 UTC to the 22:30 UTC interval covering nowMs', () => {
    const snapshot = buildRadarNowcastSnapshot(
      37.7749,
      -122.4194,
      makeOpenMeteoPayload([0, 0.8, 0.4, 0, 0, 0, 0, 0, 0]),
      nowMs,
    )

    expect(snapshot.slots[0].isoTime).toBe('2026-12-08T22:30:00.000Z')
    expect(snapshot.slots[0].offsetMinutes).toBe(0)
    expect(snapshot.isPrecipitatingNow).toBe(true)
    expect(snapshot.summary).toBe('Moderate rain now · easing in ~30m')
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
      makeOpenMeteoPayload([0, 0, 0, 0, 0.4, 0.9, 0.2, 0, 0]),
      nowMs,
    )

    expect(snapshot.isPrecipitatingNow).toBe(false)
    expect(snapshot.summary).toBe('Dry now · Light rain likely in ~45m')
  })

  it('announces active rain and when it is expected to ease', () => {
    const snapshot = buildRadarNowcastSnapshot(
      47.6062,
      -122.3321,
      makeOpenMeteoPayload([0, 0.9, 0.5, 0, 0, 0, 0, 0, 0]),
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
      makeOpenMeteoPayload([0, 0.3, 0.4, 0.5, 0.4, 0.3, 0.2, 0.2, 0.2], {
        snow: [0, 0.4, 0.5, 0.6, 0.5, 0.4, 0.3, 0.3, 0.3],
        timezone: 'America/Denver',
      }),
      nowMs,
    )

    expect(snapshot.isPrecipitatingNow).toBe(true)
    expect(snapshot.currentKind).toBe('snow')
    expect(snapshot.summary).toBe('Light snow now · continuing next 2h')
  })

  it('does not treat missing/null readings as a dry forecast', () => {
    const partialMissing = buildRadarNowcastSnapshot(
      37.7749,
      -122.4194,
      makeOpenMeteoPayload([0, 0, 0, null, 0, 0, 0, 0, 0]),
      nowMs,
    )
    expect(partialMissing.slots[2].intensity).toBe('unavailable')
    expect(partialMissing.summary).toBe('Dry now · Remainder of 2h outlook unavailable')
    expect(partialMissing.summary).not.toContain('No precipitation expected')

    const currentMissing = buildRadarNowcastSnapshot(
      37.7749,
      -122.4194,
      makeOpenMeteoPayload([0, null, 0, 0, 0, 0, 0, 0, 0]),
      nowMs,
    )
    expect(currentMissing.currentIntensity).toBe('unavailable')
    expect(currentMissing.summary).toBe('Short-range precipitation unavailable')
  })

  it('canonicalizes coordinates to the rounded cache cell before fetching and returning', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => makeOpenMeteoPayload([0, 0, 0, 0, 0, 0, 0, 0, 0]),
    })) as unknown as typeof fetch

    const snapshot = await fetchRadarNowcast(37.7749, -122.4149, fetchMock)
    expect(snapshot.location).toEqual({ lat: 37.77, lon: -122.41 })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('latitude=37.77&longitude=-122.41'),
      expect.objectContaining({ cache: 'no-store' }),
    )
  })

  it('handles empty slots and invalid payloads safely', () => {
    expect(summarizeRadarNowcast([])).toBe('Short-range precipitation unavailable')
    expect(() => buildRadarNowcastSnapshot(0, 0, null, nowMs)).toThrow()
    expect(() => buildRadarNowcastSnapshot(0, 0, { minutely_15: { time: [] } }, nowMs)).toThrow()
  })
})

describe('useRadarNowcast refresh expiration', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-08T22:20:00Z'))
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    jest.useRealTimers()
  })

  it('clears an expired snapshot after repeated refresh failures and restores once upstream recovers', async () => {
    let status = 200
    const fetchMock = jest.fn(async () => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => ({
        location: { lat: 37.77, lon: -122.42 },
        timezone: 'America/Los_Angeles',
        generatedAt: new Date(Date.now()).toISOString(),
        summary: 'Dry now · No precipitation expected next 2h',
        isPrecipitatingNow: false,
        currentKind: 'none',
        currentIntensity: 'none',
        slots: [],
      }),
    })) as unknown as typeof fetch
    globalThis.fetch = fetchMock

    const { result, unmount } = renderHook(() =>
      useRadarNowcast({ latitude: 37.77, longitude: -122.42, enabled: true }),
    )
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current?.summary).toBe('Dry now · No precipitation expected next 2h')

    // Subsequent refreshes fail; after MAX_NOWCAST_AGE_MS the stale snapshot is cleared.
    status = 502
    for (let elapsed = 0; elapsed < MAX_NOWCAST_AGE_MS; elapsed += MANIFEST_REFRESH_MS) {
      await act(async () => {
        jest.advanceTimersByTime(MANIFEST_REFRESH_MS)
        await Promise.resolve()
        await Promise.resolve()
      })
    }
    expect(result.current).toBeNull()

    // Once upstream recovers, the next scheduled retry restores the strip.
    status = 200
    await act(async () => {
      jest.advanceTimersByTime(MANIFEST_REFRESH_MS)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current?.summary).toBe('Dry now · No precipitation expected next 2h')
    unmount()
  })
})
