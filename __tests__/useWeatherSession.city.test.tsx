/**
 * City-mode characterization for useCityWeatherSession.
 * Pins seed load, cache-hit persist after clear, and route-clear flags.
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import type { WeatherData } from '@/lib/types'

jest.mock('@/lib/weather', () => ({
  fetchWeatherData: jest.fn(),
  fetchWeatherByLocation: jest.fn(),
}))
jest.mock('@/lib/location-service', () => ({
  locationService: {
    getCurrentLocation: jest.fn(),
    getLocationByIP: jest.fn(),
    isGeolocationSupported: jest.fn(() => true),
  },
}))
jest.mock('@/lib/user-cache-service', () => ({
  userCacheService: {
    getPreferences: jest.fn(() => null),
    getLastLocation: jest.fn(() => null),
    saveLastLocation: jest.fn(),
    getLocationKey: jest.fn((loc: { displayName?: string }) => loc?.displayName ?? 'key'),
    getCachedWeatherData: jest.fn(() => null),
    cacheWeatherData: jest.fn(),
    getUnitSystem: jest.fn(() => 'imperial'),
    getAutoLocationEnabled: jest.fn(() => true),
    mirrorServerPreferences: jest.fn(() => true),
    resetMirroredSettings: jest.fn(() => true),
  },
}))
jest.mock('@/lib/toast-service', () => ({
  toastService: { error: jest.fn(), warning: jest.fn(), success: jest.fn() },
}))
jest.mock('@/components/location-context', () => ({
  useLocationContext: jest.fn(),
}))
jest.mock('@/lib/auth', () => ({
  useAuth: jest.fn(),
}))

import { useCityWeatherSession } from '@/hooks/useCityWeatherSession'
import { fetchWeatherData } from '@/lib/weather'
import { useLocationContext } from '@/components/location-context'
import { useAuth } from '@/lib/auth'
import { weatherSessionCache } from '@/lib/weather-session-cache'

const mockFetchWeatherData = fetchWeatherData as jest.MockedFunction<typeof fetchWeatherData>
const mockUseLocationContext = useLocationContext as jest.Mock
const mockUseAuth = useAuth as jest.Mock

const clearLocationState = jest.fn()
const setLocationInput = jest.fn()
const setCurrentLocation = jest.fn()
const setShouldClearOnRouteChange = jest.fn()

const makeWeather = (overrides: Record<string, unknown> = {}): WeatherData => ({
  location: 'Boston',
  country: 'US',
  temperature: 60,
  unit: '°F',
  condition: 'Clear',
  description: 'clear sky',
  humidity: 50,
  wind: { speed: 5, direction: 'N' },
  pressure: '1013 hPa',
  sunrise: '06:00',
  sunset: '20:00',
  forecast: [
    {
      day: 'Monday',
      highTemp: 65,
      lowTemp: 50,
      condition: 'Clear',
      description: 'clear',
      details: {},
      hourlyForecast: [],
    },
  ],
  moonPhase: {
    phase: 'Full Moon',
    illumination: 100,
    emoji: '🌕',
    phaseAngle: 180,
    nextFullMoon: '2026-07-11',
    nextMoonset: '07:00',
  },
  uvIndex: 3,
  aqi: 25,
  pollen: { tree: {}, grass: {}, weed: {} },
  ...overrides,
})

beforeEach(() => {
  jest.clearAllMocks()
  localStorage.clear()
  mockUseLocationContext.mockReturnValue({
    locationInput: '',
    currentLocation: '',
    setLocationInput,
    setCurrentLocation,
    setShouldClearOnRouteChange,
    clearLocationState,
  })
  mockUseAuth.mockReturnValue({ profile: null, preferences: null, loading: false })
})

describe('useCityWeatherSession', () => {
  it('uses catalog coordinates for the city seed and keeps typed searches independent', async () => {
    const point = { lat: 42.36, lon: -71.06, country: 'US', displayName: 'Boston, MA, US' }
    mockFetchWeatherData.mockResolvedValueOnce(makeWeather())
    const { result } = renderHook(() => useCityWeatherSession('Boston, MA', point))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockFetchWeatherData).toHaveBeenCalledWith(point, 'imperial', expect.any(Function))
    mockFetchWeatherData.mockResolvedValueOnce(makeWeather({ location: 'Denver' }))
    await act(async () => { await result.current.handleSearch('Denver, CO') })
    expect(mockFetchWeatherData).toHaveBeenLastCalledWith('Denver, CO', 'imperial', expect.any(Function))
  })

  it('loads seed weather and disables route-clear while mounted', async () => {
    mockFetchWeatherData.mockResolvedValueOnce(makeWeather())

    const { result, unmount } = renderHook(() => useCityWeatherSession('Boston, MA'))

    await waitFor(() => {
      expect(result.current.weather?.location).toBe('Boston')
      expect(result.current.loading).toBe(false)
    })

    expect(clearLocationState).toHaveBeenCalled()
    expect(setShouldClearOnRouteChange).toHaveBeenCalledWith(false)
    expect(mockFetchWeatherData).toHaveBeenCalledWith('Boston, MA', 'imperial', expect.any(Function))
    expect(weatherSessionCache.getLastDisplayed()?.location).toBe('Boston, MA')

    unmount()
    expect(setShouldClearOnRouteChange).toHaveBeenCalledWith(true)
  })

  it('shows primary readings without caching a partial result or accepting a late response from a previous city', async () => {
    let finish!: (value: WeatherData) => void
    mockFetchWeatherData.mockImplementationOnce((_query, _units, publish) => {
      publish?.(makeWeather({ environmentPending: true, aqi: null }))
      return new Promise(resolve => { finish = resolve })
    })
    const { result, rerender } = renderHook((city: string) => useCityWeatherSession(city), { initialProps: 'Boston, MA' })
    await waitFor(() => expect(result.current.weather?.environmentPending).toBe(true))
    expect(result.current.loading).toBe(false)
    expect(weatherSessionCache.getSearch('Boston, MA', 'imperial')).toBeFalsy()
    mockFetchWeatherData.mockResolvedValueOnce(makeWeather({ location: 'Denver' }))
    rerender('Denver, CO')
    await waitFor(() => expect(result.current.weather?.location).toBe('Denver'))
    await act(async () => { finish(makeWeather()) })
    expect(result.current.weather?.location).toBe('Denver')
    expect(weatherSessionCache.getLastDisplayed()?.location).toBe('Denver, CO')
  })

  it('clears the previous city only once per route even when effects replay', async () => {
    mockFetchWeatherData.mockResolvedValue(makeWeather())
    const { result, rerender } = renderHook((seed: string) => useCityWeatherSession(seed), {
      initialProps: 'Boston, MA',
      reactStrictMode: true,
    })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(clearLocationState).toHaveBeenCalledTimes(1)
    rerender('Denver, CO')
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(clearLocationState).toHaveBeenCalledTimes(2)
  })

  it('serves search-cache hits and rewrites last-displayed after clear', async () => {
    const cached = makeWeather({ location: 'Boston' })
    localStorage.setItem(
      'weather-search-cache',
      JSON.stringify({
        'boston, ma|imperial': { data: cached, timestamp: Date.now() },
      }),
    )

    const { result } = renderHook(() => useCityWeatherSession('Boston, MA'))

    await waitFor(() => {
      expect(result.current.weather?.location).toBe('Boston')
      expect(result.current.loading).toBe(false)
    })

    expect(mockFetchWeatherData).not.toHaveBeenCalled()
    expect(weatherSessionCache.getLastDisplayed()?.location).toBe('Boston, MA')
  })

  it('keeps the route seed in location context after load, not the bare API city name', async () => {
    mockFetchWeatherData.mockResolvedValueOnce(
      makeWeather({ location: 'San Ramon' }),
    )

    renderHook(() => useCityWeatherSession('San Ramon, CA'))

    // Wait for applyWeather/persistWeather — not just fetchWeatherData —
    // so the final setLocationInput + cache write are settled.
    await waitFor(() => {
      expect(mockFetchWeatherData).toHaveBeenCalledWith('San Ramon, CA', 'imperial', expect.any(Function))
      const locationWrites = setLocationInput.mock.calls.map((c) => c[0])
      expect(locationWrites.at(-1)).toBe('San Ramon, CA')
      expect(weatherSessionCache.getLastDisplayed()?.location).toBe('San Ramon, CA')
    })
  })

  it('retries the original pin after an outage without re-geocoding', async () => {
    const pin = { lat: 42.36, lon: -71.06, displayName: 'Boston', country: 'US' }
    mockFetchWeatherData.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce(makeWeather())
    const { result } = renderHook(() => useCityWeatherSession('Boston', pin))
    await waitFor(() => expect(result.current.error).toBe('Unavailable'))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.weather?.temperature).toBe(60))
    expect(result.current.error).toBe('')
    expect(mockFetchWeatherData).toHaveBeenLastCalledWith(pin, 'imperial', expect.any(Function))
  })

  it('sets error when seed fetch fails', async () => {
    mockFetchWeatherData.mockRejectedValueOnce(new Error('City not found'))

    const { result } = renderHook(() => useCityWeatherSession('Atlantis'))

    await waitFor(() => {
      expect(result.current.error).toBe('City not found')
      expect(result.current.loading).toBe(false)
    })

    expect(result.current.weather).toBeNull()
  })
})

it('keeps the new city when the previous page finishes loading air quality after navigation', async () => {
  let finish!: (value: WeatherData) => void
  const delayed = new Promise<WeatherData>(resolve => { finish = resolve })
  mockFetchWeatherData.mockImplementationOnce(async (_input, _units, onForecast) => {
    onForecast?.(makeWeather({ environmentPending: true, aqi: null }))
    return delayed
  })
  const first = renderHook(() => useCityWeatherSession('Boston, MA'))
  await waitFor(() => expect(first.result.current.weather?.environmentPending).toBe(true))
  first.unmount()

  mockFetchWeatherData.mockResolvedValueOnce(makeWeather({ location: 'Denver' }))
  const second = renderHook(() => useCityWeatherSession('Denver, CO'))
  await waitFor(() => expect(second.result.current.weather?.location).toBe('Denver'))
  await act(async () => { finish(makeWeather()); await delayed })

  expect(setCurrentLocation).toHaveBeenLastCalledWith('Denver, CO')
  expect(weatherSessionCache.getLastDisplayed()?.location).toBe('Denver, CO')
})
