/**
 * City weather session: shared loader + route seed bootstrap.
 */
import { useCallback, useEffect, useRef } from 'react'
import type { GeocodedLocation } from '@/lib/weather/weather-geocoding'
import { useLocationContext } from '@/components/location-context'
import { useWeatherSession } from '@/hooks/useWeatherSession'

export type UseCityWeatherSessionResult = {
  weather: ReturnType<typeof useWeatherSession>['weather']
  loading: boolean
  error: string
  retry: () => void
  hasSearched: boolean
  remainingSearches: number
  handleSearch: ReturnType<typeof useWeatherSession>['handleSearch']
  handleLocationSearch: ReturnType<typeof useWeatherSession>['handleLocationSearch']
}

export function useCityWeatherSession(seed: string, catalogLocation?: GeocodedLocation): UseCityWeatherSessionResult {
  const {
    weather,
    loading,
    error,
    hasSearched,
    remainingSearches,
    handleSearch,
    handleLocationSearch,
    loadQuery,
    resetWeatherState,
  } = useWeatherSession({
    enforceRateLimit: false,
    initiallyLoading: true,
  })

  const {
    setLocationInput,
    setCurrentLocation,
    setShouldClearOnRouteChange,
    clearLocationState,
  } = useLocationContext()

  // Replaying effects for the same route must not discard its fresh hourly data.
  const initializedSeed = useRef<string | null>(null)
  useEffect(() => {
    if (!seed.trim() || initializedSeed.current === seed) return
    initializedSeed.current = seed
    clearLocationState()
    setLocationInput(seed)
    setCurrentLocation(seed)
    resetWeatherState()
  }, [
    seed,
    clearLocationState,
    setCurrentLocation,
    setLocationInput,
    resetWeatherState,
  ])

  const retry = useCallback(() => {
    void loadQuery(seed, {
      catalogLocation,
      bypassRateLimit: true,
      toastOnError: false,
      // Keep the route seed in the search bar (e.g. "San Ramon, CA").
      // Overwriting with the API-resolved bare city name dropped state/country
      // and made re-search ambiguous. WeatherDisplay still uses weather.location.
      preferResolvedLocation: false,
    })
  }, [seed, catalogLocation, loadQuery])

  useEffect(() => {
    if (!seed.trim()) return
    setShouldClearOnRouteChange(false)
    retry()
    return () => {
      setShouldClearOnRouteChange(true)
    }
  }, [seed, retry, setShouldClearOnRouteChange])

  return {
    retry,
    weather,
    loading,
    error,
    hasSearched,
    remainingSearches,
    handleSearch,
    handleLocationSearch,
  }
}
