import { act, renderHook, waitFor } from '@testing-library/react'
import { useWarningsDesk } from '@/hooks/useWarningsDesk'

const filters = 'state=TX&event=Tornado+Warning&search=Austin'
let params = new URLSearchParams(filters)
jest.mock('next/navigation', () => ({ useSearchParams: () => params }))
const london = { lat: 51.5, lon: -.12, label: 'London' }
let mockPin = london
let mockResolving = false
jest.mock('@/hooks/use-active-pin', () => ({ useActivePinState: () => ({ pin: mockResolving ? null : mockPin, label: mockPin.label, isResolving: mockResolving }) }))
const original = global.fetch
afterEach(() => {
  global.fetch = original
  mockPin = london
  mockResolving = false
  params = new URLSearchParams(filters)
  jest.useRealTimers()
})
it.each(['outside-nws', 'unavailable'] as const)('preserves %s coverage independently of an empty national list', async (coverage) => {
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const point = String(input).includes('point=')
    return { ok: !(point && coverage === 'unavailable'), json: async () => point ? { alerts: [], coverage } : { alerts: [], reports: [], type: 'FeatureCollection', features: [] } } as Response
  })
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.pointCoverage).toBe(coverage))
  expect(result.current.onYou).toEqual([])
  expect(result.current.stateFilter).toBe('TX')
  expect(result.current.eventFilter).toBe('Tornado Warning')
  expect(result.current.search).toBe('Austin')
  expect(result.current.pin?.label).toBe('London')
  const pointUrl = (global.fetch as jest.Mock).mock.calls.map(([url]) => String(url)).find((url) => url.includes('point='))
  expect(pointUrl).not.toContain('harm=1')
})

const local = {
  id: 'local', warningEventId: 'winter', event: 'Winter Storm Warning', ugc: ['CAZ082'],
  sent: '2026-01-01T01:00:00Z', expires: '2099-01-01T02:00:00Z', geometry: null,
  areaDesc: 'Siskiyou County', headline: 'Winter Storm Warning', instruction: 'California instructions',
}
const remote = { ...local, id: 'remote', ugc: ['ORZ027'], areaDesc: 'Oregon', instruction: 'Oregon instructions' }
const shasta = { lat: 41.40932, lon: -122.19501, label: 'Mount Shasta' }

function response(alerts: unknown[]): Response {
  return { ok: true, json: async () => ({ alerts }) } as Response
}

it.each([true, false])('preserves point-only instructions despite filters and report failures (national failure %s)', async failed => {
  mockPin = shasta
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('point=')) return response([local])
    if (failed || String(input).includes('reports')) throw new Error('Offline')
    return response([remote])
  })
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.onYou).toEqual([local]))
  expect(result.current.selected?.instruction).toBe('California instructions')
  expect(result.current.alerts).toEqual(failed ? [] : [remote])
  expect(result.current.elsewhere).toEqual([])
  expect(Boolean(result.current.error)).toBe(failed)
})

it('discards a late response from a previous pin', async () => {
  mockPin = shasta
  let finish!: (r: Response) => void
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes('point=41.')) return new Promise<Response>(resolve => { finish = resolve })
    return response(String(input).includes('point=') ? [remote] : [])
  })
  const { result, rerender } = renderHook(() => useWarningsDesk())
  mockPin = { label: 'Oregon', lat: 42.3, lon: -122.4 }
  rerender()
  await waitFor(() => expect(result.current.onYou).toEqual([remote]))
  await act(async () => finish(response([local])))
  expect(result.current.onYou).toEqual([remote])
  expect(result.current.selected).toEqual(remote)
})

it('shows the newest revision once, with the same area and text on the map', async () => {
  mockPin = shasta
  const updated = { ...local, id: 'revision', sent: '2026-01-01T01:10:00Z', instruction: 'Updated',
    geometry: { type: 'Polygon', coordinates: [[[-123, 41], [-122, 41], [-122, 42], [-123, 42], [-123, 41]]] } }
  global.fetch = jest.fn(async (input: RequestInfo | URL) => response(String(input).includes('point=') ? [local] : [updated]))
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.onYou).toEqual([updated]))
  expect(result.current.geoJson.features).toHaveLength(1)
  expect(result.current.geoJson.features[0].properties?.instruction).toEqual('Updated')
})

it('lets slow alerts and reports finish before polling again', async () => {
  jest.useFakeTimers()
  mockPin = shasta
  const signals: AbortSignal[] = []
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    signals.push(init!.signal!)
    await new Promise(resolve => setTimeout(resolve, 16_000))
    if (String(input).includes('point=')) return response([local])
    if (String(input).includes('alerts')) return response([remote])
    const report = String(input).includes('days=')
      ? { lat: 42, lon: -122, category: 'snow', date: '2026-12-26', time: '0123' }
      : { latitude: 41, longitude: -122, report_type: 'snow', description: 'Snow' }
    return { ok: true, json: async () => ({ reports: [report] }) } as Response
  })
  const { result, unmount } = renderHook(() => useWarningsDesk())
  await act(async () => { await jest.advanceTimersByTimeAsync(16_000) })
  expect(signals).toHaveLength(4)
  expect(result.current.onYou).toEqual([local])
  expect(result.current.alerts).toEqual([remote])
  expect(result.current.mapPoints.map(p => p.kind)).toEqual(['lsr', 'community'])
  await act(async () => { await jest.advanceTimersByTimeAsync(15_000) })
  expect(signals).toHaveLength(8)
  unmount()
  expect(signals.slice(4).every(signal => signal.aborted)).toBe(true)
})

it('preserves the linked warning through initial geocoding but resets it for a new pin', async () => {
  params = new URLSearchParams('alert=remote')
  mockPin = shasta
  mockResolving = true
  global.fetch = jest.fn(async (input: RequestInfo | URL) => response(String(input).includes('point=') ? [local] : [remote]))
  const { result, rerender } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.selected).toEqual(remote))
  mockResolving = false
  rerender()
  await waitFor(() => expect(result.current.onYou).toEqual([local]))
  expect(result.current.selected).toEqual(remote)
  mockPin = { label: 'Weed, CA', lat: 41.42, lon: -122.38 }
  rerender()
  await waitFor(() => expect(result.current.selected).toEqual(local))
})

it('honors Back to a linked alert without overriding manual selections between navigations', async () => {
  params = new URLSearchParams('alert=remote')
  mockPin = shasta
  global.fetch = jest.fn(async (input: RequestInfo | URL) => response(String(input).includes('point=') ? [local] : [remote]))
  const { result, rerender } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.selected?.id).toBe('remote'))
  act(() => result.current.setSelectedId('local'))
  rerender()
  expect(result.current.selected?.id).toBe('local')
  params = new URLSearchParams()
  rerender()
  params = new URLSearchParams('alert=remote')
  rerender()
  expect(result.current.selected?.id).toBe('remote')
  params = new URLSearchParams('alert=local')
  rerender()
  expect(result.current.selected?.id).toBe('local')
})

it.each([false, true])('keeps retained national polygons out of current pin coverage (point match=%s)', async confirmed => {
  mockPin = shasta
  params = new URLSearchParams()
  const retained = { ...local, id: 'earlier', instruction: 'Retained',
    geometry: { type: 'Polygon', coordinates: [[[-123, 41], [-122, 41], [-122, 42], [-123, 42], [-123, 41]]] } }
  global.fetch = jest.fn(async (input: RequestInfo | URL) => String(input).includes('point=')
    ? response(confirmed ? [local] : [])
    : { ok: true, json: async () => ({ alerts: [retained], freshness: 'retained' }) } as Response)
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.retained).toBe(true))
  await waitFor(() => expect(result.current.pointCoverage).toBe(confirmed ? 'supported' : 'unavailable'))
  expect(result.current.onYou).toEqual(confirmed ? [local] : [])
  expect(result.current.elsewhere).toEqual(confirmed ? [] : [retained])
})

it('reports uncertain coverage when a newer geometry-free revision changes the confirmed zone set', async () => {
  mockPin = shasta
  const expanded = { ...local, id: 'expanded', sent: '2026-01-01T01:10:00Z', ugc: ['CAZ082', 'CAZ083'] }
  global.fetch = jest.fn(async input => response(String(input).includes('point=') ? [local] : [expanded]))
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.pointCoverage).toBe('unavailable'))
})

it('keeps independently confirmed instructions when another event changes scope', async () => {
  mockPin = shasta
  const expanded = { ...local, id: 'expanded', sent: '2026-01-01T01:10:00Z', ugc: ['CAZ082', 'CAZ083'] }
  const tornado = { ...local, id: 'tor', warningEventId: 'tor', event: 'Tornado Warning' }
  global.fetch = jest.fn(async input => response(String(input).includes('point=') ? [local, tornado] : [expanded]))
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.onYou).toEqual([tornado]))
})

it.each([false, true])('isolates a partially superseded advisory without clearing uncertain coverage (local match=%s)', async confirmed => {
  mockPin = shasta
  params = new URLSearchParams()
  const older = { ...local, id: 'older', ugc: ['CAZ082', 'CAZ083'] }
  const newer = { ...local, id: 'newer', ugc: ['CAZ082'], sent: '2026-01-01T01:10:00Z' }
  const tornado = { ...local, id: 'tor', warningEventId: 'tor', event: 'Tornado Warning' }
  global.fetch = jest.fn(async input => response(String(input).includes('point=')
    ? confirmed ? [newer, tornado] : [older]
    : confirmed ? [older, remote] : [newer]))
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.pointCoverage).toBe(confirmed ? 'supported' : 'unavailable'))
  expect(result.current.onYou).toEqual(confirmed ? [tornado, newer] : [])
  if (confirmed) expect(result.current.elsewhere).toEqual([remote])
})

it('keeps a fresh covering polygon when the point advisory is the older revision', async () => {
  mockPin = shasta
  params = new URLSearchParams()
  const older = { ...local, id: 'older', ugc: ['CAZ082', 'CAZ083'] }
  const newer = { ...local, id: 'newer', sent: '2026-01-01T01:10:00Z' }
  const tornado = { ...local, id: 'tor', warningEventId: 'tor', event: 'Tornado Warning',
    geometry: { type: 'Polygon', coordinates: [[[-123, 41], [-122, 41], [-122, 42], [-123, 42], [-123, 41]]] } }
  global.fetch = jest.fn(async input => response(String(input).includes('point=') ? [older] : [newer, tornado]))
  const { result } = renderHook(() => useWarningsDesk())
  await waitFor(() => expect(result.current.pointCoverage).toBe('supported'))
  expect(result.current.onYou).toEqual([tornado])
})
