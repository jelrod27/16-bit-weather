/**
 * useHomeHubData request pipeline.
 *
 * Each hub card fetch used to be `fetch().then(handler)` with the try/catch
 * inside the handler, so a fetch that rejected before the handler ran (a
 * navigation abort or a network failure) escaped Promise.all into the
 * effect's `void` call: an unhandled rejection in Sentry and, for network
 * failures, a card stuck on its loading state until the next refresh.
 * Sentry 16BIT-WEATHER-WEB-B and 16BIT-WEATHER-WEB-8.
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { useHomeHubData } from '@/hooks/use-home-hub-data'
import type { HubUserLocation } from '@/lib/home/hub-utils'

const PLEASANTON: HubUserLocation = {
  lat: 37.662544,
  lon: -121.874919,
  locationLabel: 'Pleasanton, CA',
  country: 'US',
}

function okJson(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response
}

function abortError(): Error {
  const error = new Error('signal is aborted without reason')
  error.name = 'AbortError'
  return error
}

describe('useHomeHubData', () => {
  const realFetch = global.fetch

  afterEach(() => {
    global.fetch = realFetch
  })

  it('clears the stargazer card loading state when its fetch fails at the network level', async () => {
    global.fetch = jest.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.startsWith('/api/stargazer')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return Promise.resolve(okJson({ alerts: [], happeningNow: [], pointRisk: null }))
    }) as unknown as typeof fetch

    const { result } = renderHook(() => useHomeHubData(PLEASANTON))

    await waitFor(() => expect(result.current.stargazer.loading).toBe(false))
    expect(result.current.stargazer.score).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it.each(['No astronomical darkness at this location tonight.', 'Photography score unavailable: complete weather, seeing and transparency readings are needed.'])('preserves unavailable score: %s', async summary => {
    global.fetch = jest.fn(async (input: RequestInfo | URL) => okJson(
      String(input).startsWith('/api/stargazer')
        ? { score: { overall: null, label: 'Unavailable', subScores: null, color: '#9ca3af', summary } }
        : { alerts: [], happeningNow: [], pointRisk: null },
    ))
    const { result } = renderHook(() => useHomeHubData(PLEASANTON))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.stargazer.score).toBeNull()
    expect(result.current.stargazer.label).toBe('Unavailable')
    expect(result.current.stargazer.summary).toBe(summary)
  })

  it('does not leak an unhandled rejection when unmounted while requests are in flight', async () => {
    const unhandled = jest.fn()
    process.on('unhandledRejection', unhandled)

    global.fetch = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(abortError()))
      })
    }) as unknown as typeof fetch

    const { unmount } = renderHook(() => useHomeHubData(PLEASANTON))
    unmount()

    // Let the rejected chains settle and Node report anything unhandled.
    await new Promise((resolve) => setTimeout(resolve, 20))
    process.off('unhandledRejection', unhandled)

    expect(unhandled).not.toHaveBeenCalled()
  })
})

it('reports unsupported coverage for an international city instead of no warnings', async () => {
  const realFetch = global.fetch
  global.fetch = jest.fn().mockResolvedValue(okJson({ alerts: [], coverage: 'outside-nws', happeningNow: [] }))
  try {
    const { result } = renderHook(() => useHomeHubData({ lat: 51.5, lon: -0.12, country: 'GB', locationLabel: 'London' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts.coverage).toBe('outside-nws')
    expect(result.current.alerts.count).toBeNull()
  } finally { global.fetch = realFetch }
})

it('keeps a point-feed warning nearby when its polygon excludes the viewed city', async () => {
  const realFetch = global.fetch
  const warning = { id: 'nearby', warningEventId: 'event', event: 'Tornado Warning', severity: 'Severe', urgency: 'Immediate', expires: '2099-01-01',
    geometry: { type: 'Polygon', coordinates: [[[-121.7, 37.6], [-121.6, 37.6], [-121.6, 37.7], [-121.7, 37.7], [-121.7, 37.6]]] } }
  global.fetch = jest.fn().mockResolvedValue(okJson({ checkedAt: new Date().toISOString(), freshness: 'live-fallback', alerts: [warning], happeningNow: [] }))
  try {
    const { result } = renderHook(() => useHomeHubData(PLEASANTON))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts.count).toBe(0)
    expect(result.current.alerts.nearbyCount).toBe(1)
  } finally { global.fetch = realFetch }
})

it('counts one event when the national snapshot and local feed carry different updates', async () => {
  const realFetch = global.fetch
  const base = { warningEventId: 'same-event', event: 'Tornado Warning', severity: 'Severe', urgency: 'Immediate', expires: '2099-01-01',
    geometry: { type: 'Polygon', coordinates: [[[-122, 37.5], [-121.7, 37.5], [-121.7, 37.8], [-122, 37.8], [-122, 37.5]]] } }
  global.fetch = jest.fn(async (url) => okJson({ checkedAt: new Date().toISOString(), freshness: 'live-fallback', alerts: String(url).includes('point=')
    ? [{ ...base, id: 'new', sent: '2026-09-25T12:00:00Z' }]
    : [{ ...base, id: 'old', sent: '2026-09-25T11:00:00Z' }], happeningNow: [] }))
  try {
    const { result } = renderHook(() => useHomeHubData(PLEASANTON))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts.count).toBe(1)
    expect(result.current.alerts.topAlertId).toBe('new')
  } finally { global.fetch = realFetch }
})

it('does not promote another segment when the point feed confirms only one segment', async () => {
  const realFetch = global.fetch
  const a = { id: 'a', warningEventId: 'shared', ugc: ['COC001'], geometry: null, event: 'Tornado Warning', severity: 'Severe', urgency: 'Immediate', expires: '2099-01-01' }
  const b = { ...a, id: 'b', ugc: ['COC003'] }
  global.fetch = jest.fn(async (url) => okJson({ checkedAt: new Date().toISOString(), freshness: 'live-fallback', alerts: String(url).includes('point=') ? [a] : [a, b], happeningNow: [] }))
  try {
    const { result } = renderHook(() => useHomeHubData(PLEASANTON))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts.count).toBe(1)
    expect(result.current.alerts.topAlertId).toBe('a')
  } finally { global.fetch = realFetch }
})

it('does not count a retained polygon as current coverage after an empty point check', async () => {
  const realFetch = global.fetch
  const polygon = { id: 'old', event: 'Tornado Warning', expires: '2099-01-01',
    geometry: { type: 'Polygon', coordinates: [[[-122, 37], [-121, 37], [-121, 38], [-122, 38], [-122, 37]]] } }
  global.fetch = jest.fn(async url => okJson({ checkedAt: new Date().toISOString(), freshness: String(url).includes('point=') ? 'live-fallback' : 'retained', alerts: String(url).includes('point=') ? [] : [polygon], happeningNow: [] }))
  try {
    const { result } = renderHook(() => useHomeHubData(PLEASANTON))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts.count).toBeNull()
  } finally { global.fetch = realFetch }
})

describe('local alert coverage', () => {
  const realFetch = global.fetch
  const fremont = { lat: 37.5483, lon: -121.9886, locationLabel: 'Fremont, CA', country: 'US' }
  const events = ['Flood Advisory', 'Coastal Flood Advisory', 'Wind Advisory', 'Flood Watch'].map((event, i) => ({
    id: 'alert-' + i, event, geometry: null, expires: '2099-01-01', urgency: 'Expected',
    severity: ['Minor', 'Minor', 'Moderate', 'Severe'][i],
  }))
  const current = { freshness: 'live-fallback', checkedAt: new Date().toISOString() }
  afterEach(() => {
    global.fetch = realFetch
    jest.useRealTimers()
  })

  it('includes Fremont watches and advisories even when there are no short-fuse warnings', async () => {
    global.fetch = jest.fn(async input => {
      const params = new URL(String(input), 'https://example.org').searchParams
      const local = params.get('point') === '37.5483,-121.9886' && !params.has('harm')
      return okJson({ ...current, alerts: local ? events : [] })
    })
    const { result } = renderHook(() => useHomeHubData(fremont))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts).toMatchObject({ count: 4, headline: 'Flood Watch', topAlertId: 'alert-3' })
  })

  it('matches a newer national Flood Warning polygon when the point feed is still empty', async () => {
    const flood = {
      ...events[0], id: 'polygon', event: 'Flood Warning',
      geometry: { type: 'Polygon', coordinates: [[[-122, 37], [-121, 37], [-121, 38], [-122, 38], [-122, 37]]] },
    }
    global.fetch = jest.fn(async input => {
      const url = new URL(String(input), 'https://example.org')
      const full = url.pathname === '/api/weather/alerts' && !url.searchParams.has('point') && !url.searchParams.has('harm')
      return okJson({ ...current, alerts: full ? [flood] : [] })
    })
    const { result } = renderHook(() => useHomeHubData(fremont))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts).toMatchObject({ count: 1, topAlertId: 'polygon' })
  })

  it('keeps Warning Center priority when non-short-fuse products have different severities', async () => {
    const flood = { ...events[2], event: 'Flood Warning', urgency: 'Immediate' }
    const watch = { ...events[3], urgency: 'Future' }
    global.fetch = jest.fn(async input => okJson({ ...current, alerts: String(input).includes('point=') ? [flood, watch] : [] }))
    const { result } = renderHook(() => useHomeHubData(fremont))
    await waitFor(() => expect(result.current.alerts.count).toBe(2))
    expect(result.current.alerts.headline).toBe('Flood Watch')
  })

  it('preserves confirmed local hazards through a partial national advisory revision', async () => {
    const advisory = { ...events[2], warningEventId: 'wind', ugc: ['CAC001'], sent: '2026-12-30T12:01:00Z' }
    const old = { ...advisory, id: 'old', ugc: ['CAC001', 'CAC003'], sent: '2026-12-30T12:00:00Z' }
    const tornado = { ...events[3], event: 'Tornado Warning', id: 'tornado' }
    global.fetch = jest.fn(async input => okJson({ ...current, alerts: String(input).includes('point=') ? [advisory, tornado] : [old] }))
    const { result } = renderHook(() => useHomeHubData(fremont))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts).toMatchObject({ count: 2, topAlertId: 'tornado', otherEvents: ['Wind Advisory'] })
  })

  it('shows the urgent warning first and keeps local coverage when nationwide data fails', async () => {
    global.fetch = jest.fn(async input => {
      if (!String(input).includes('point=')) throw new Error('offline')
      const tornado = { ...events[0], event: 'Tornado Warning', id: 'tornado' }
      return okJson({ ...current, alerts: [...events, tornado] })
    })
    const { result } = renderHook(() => useHomeHubData(fremont))
    await waitFor(() => expect(result.current.alerts.count).toBe(5))
    expect(result.current.alerts.topAlertId).toBe('tornado')
  })

  it.each([
    { ...current, alerts: undefined },
    { ...current, checkedAt: undefined },
    { ...current, checkedAt: new Date(Date.now() - 181_000).toISOString() },
    { ...current, freshness: 'retained' },
    { ...current, total: 1 },
  ])('never clears an unverified point response %j', async body => {
    global.fetch = jest.fn(async input => okJson({ alerts: [], ...(String(input).includes('point=') ? body : current) }))
    const { result } = renderHook(() => useHomeHubData(fremont))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.alerts.coverage).toBe('unavailable')
    expect(result.current.alerts.count).toBeNull()
  })
  it('expires an empty result at the source deadline even while the next check is pending', async () => {
    jest.useFakeTimers()
    let requests = 0
    global.fetch = jest.fn(async input => {
      if (String(input).includes('/alerts?') && String(input).includes('point=')) {
        if (++requests > 1) return new Promise<Response>(() => {})
        return okJson({ ...current, alerts: [], checkedAt: new Date(Date.now() - 110_000).toISOString() })
      }
      return okJson({ alerts: [] })
    })
    const { result } = renderHook(() => useHomeHubData(fremont))
    await act(async () => { await jest.advanceTimersByTimeAsync(0) })
    expect(result.current.alerts.count).toBe(0)
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000) })
    expect(requests).toBe(2)
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000) })
    expect(result.current.alerts.count).toBeNull()
    expect(result.current.alerts.coverage).toBe('unavailable')
  })

  it('never applies a late clear from the previous city to the new location', async () => {
    let resolveFirst!: (response: Response) => void
    global.fetch = jest.fn(async input => {
      if (String(input).includes('point=37.662544')) return new Promise<Response>(resolve => { resolveFirst = resolve })
      return okJson({ ...current, alerts: String(input).includes('point=') ? events : [] })
    })
    const { result, rerender } = renderHook(pin => useHomeHubData(pin), { initialProps: PLEASANTON })
    rerender(fremont)
    await waitFor(() => expect(result.current.alerts.count).toBe(4))
    await act(async () => resolveFirst(okJson({ ...current, alerts: [] })))
    expect(result.current.alerts.count).toBe(4)
  })
})
