import { renderHook, waitFor } from '@testing-library/react'
import { useActivePinState } from '@/hooks/use-active-pin'
import { useHubLocation } from '@/hooks/use-hub-location'
import type { WeatherData } from '@/lib/types'

let mockLocation = '37.7497, -121.9547'
jest.mock('@/components/location-context', () => ({
  useLocationContext: () => ({ locationInput: mockLocation }),
}))
jest.mock('@/lib/warnings/persist-pin', () => ({
  PIN_CHANGE_EVENT: 'test-pin', readPersistedPinLabel: () => null,
}))

const originalFetch = global.fetch
beforeEach(() => { global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 400 }) })
afterEach(() => { global.fetch = originalFetch; mockLocation = '37.7497, -121.9547' })

it('resolves a coordinate pin without sending it as a city name', () => {
  const { result } = renderHook(() => useActivePinState())
  expect(global.fetch).not.toHaveBeenCalled()
  expect(result.current.pin).toMatchObject({ lat: 37.7497, lon: -121.9547 })
  expect(result.current.isResolving).toBe(false)
})

it('restores coordinates locally when a cached hub label is already a point', () => {
  const { result } = renderHook(() => useHubLocation({ location: '0, +5.25' } as WeatherData))
  expect(global.fetch).not.toHaveBeenCalled()
  expect(result.current).toMatchObject({ lat: 0, lon: 5.25 })
})

it('does not forward an out-of-range coordinate label to city search', () => {
  const { result } = renderHook(() => useHubLocation({ location: '91, 1' } as WeatherData))
  expect(global.fetch).not.toHaveBeenCalled()
  expect(result.current).toBeNull()
})

it('reuses the home geocode cache for the same warning pin', async () => {
  mockLocation = 'Mount Shasta, CA'
  const coords = { lat: 41.40932, lon: -122.19501 }
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [coords] })
  const home = renderHook(() => useHubLocation({ location: mockLocation.toUpperCase() } as WeatherData))
  await waitFor(() => expect(home.result.current).toMatchObject(coords))
  home.unmount()
  const desk = renderHook(() => useActivePinState())
  expect(desk.result.current.pin).toEqual({ ...coords, label: mockLocation })
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

it.each([true, false])('keeps a changed named pin pending until the lookup settles (ok=%s)', async ok => {
  mockLocation = ok ? 'Medford, OR' : 'Phoenix, OR'
  let finish!: (result: Response) => void
  global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => [{ lat: 42.3, lon: -122.9 }] })
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
  const renders: boolean[] = []
  const { result, rerender } = renderHook(() => {
    const state = useActivePinState()
    if (state.label.startsWith('Unknown')) renders.push(state.isResolving)
    return state
  })
  await waitFor(() => expect(result.current.pin?.label).toBe(mockLocation))
  mockLocation = 'Unknown town ' + ok
  rerender()
  expect(result.current.pin).toBeNull()
  expect(renders[0]).toBe(true)
  finish({ ok, json: async () => [] } as unknown as Response)
  await waitFor(() => expect(result.current.isResolving).toBe(false))
  expect(result.current.pin).toBeNull()
})
