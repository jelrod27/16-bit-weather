import { act, renderHook, waitFor } from '@testing-library/react'
import { useWarningsDesk } from '@/hooks/useWarningsDesk'

const params = new URLSearchParams('state=TX&event=Tornado+Warning&search=Austin')
jest.mock('next/navigation', () => ({ useSearchParams: () => params }))
const london = { lat: 51.5, lon: -.12, label: 'London' }
let mockPin = london
jest.mock('@/hooks/use-active-pin', () => ({ useActivePinState: () => ({ pin: mockPin, label: mockPin.label, isResolving: false }) }))
const original = global.fetch
afterEach(() => { global.fetch = original; mockPin = london })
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
