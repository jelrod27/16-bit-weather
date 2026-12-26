"use client"

/**
 * 16-Bit Weather Platform - v1.0.0
 * 
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 * 
 * Use Limitation: 5 users
 * See LICENSE file for full terms
 */


import type { JSX, ReactNode } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import PageWrapper from '@/components/page-wrapper'
import WeatherSearch from '@/components/weather-search'
import { useTheme } from '@/components/theme-provider'
import { Loader2 } from 'lucide-react'
import { ResponsiveContainer } from '@/components/responsive-container'
import dynamic from 'next/dynamic'
import SaveLocationButton from '@/components/weather/save-location-button'
import { locationInputToSlug } from '@/lib/city-slug'
import { useHubLocation } from '@/hooks/use-hub-location'
import type { GeocodedLocation } from '@/lib/weather/weather-geocoding'
import { useCityWeatherSession } from '@/hooks/useCityWeatherSession'
import { usePrecipitationHistory } from '@/hooks/usePrecipitationHistory'
import { ForecastLocation } from '@/components/weather/forecast-location'

const WeatherDisplay = dynamic(() => import('@/components/weather-display').then(mod => mod.WeatherDisplay), {
  loading: WeatherLoading,
})

function WeatherLoading(): JSX.Element {
  return (
    <div className="flex justify-center items-center pt-8" role="status">
      <Loader2 className="h-8 w-8 animate-spin text-weather-primary" />
      <span className="ml-2 text-weather-text">Loading weather data...</span>
    </div>
  )
}

interface CityWeatherClientProps {
  city: {
    name: string
    state: string
    searchTerm: string
    title: string
    description: string
    content: {
      intro: string
      climate: string
      patterns: string
    }
  }
  catalogLocation?: GeocodedLocation
  citySlug: string
  heading?: ReactNode
  climateGuide?: ReactNode
}

export default function CityWeatherClient({ city, citySlug, catalogLocation, heading, climateGuide }: CityWeatherClientProps): JSX.Element {
  const router = useRouter()
  const searchParams = useSearchParams()
  const routedLocation = searchParams.get('location')?.trim()
  const { theme } = useTheme()

  const {
    weather,
    loading,
    error,
    retry,
    handleLocationSearch,
  } = useCityWeatherSession(
    routedLocation || city.searchTerm,
    routedLocation ? undefined : catalogLocation,
  )

  // Keep the location row in place while the forecast loads. A routed pin
  // can override this slug, so never label it with the slug's city.
  const location = loading && !routedLocation ? city.searchTerm : !error && !loading ? weather?.location : undefined
  const precipitation = usePrecipitationHistory(
    weather?.coordinates?.lat,
    weather?.coordinates?.lon,
  )
  const hubLocation = useHubLocation(weather)
  // Fetch the display code alongside the network request, before the readings arrive.
  useEffect(() => {
    void import('@/components/weather-display').catch(() => {
      // The dynamic component handles loading errors when it mounts.
    })
  }, [])
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const toggleDay = useCallback((index: number) => {
    setSelectedDay(current => current === index ? null : index)
  }, [])

  useEffect(() => {
    setSelectedDay(null)
  }, [citySlug])

  const handleSearch = (locationInput: string) => {
    if (!locationInput?.trim()) return
    const slug = locationInputToSlug(locationInput)
    setSelectedDay(null)
    router.push(`/weather/${slug}`)
  }

  return (
    <PageWrapper
      weatherLocation={weather?.location}
      weatherCoordinates={loading ? (routedLocation ? undefined : catalogLocation) : weather?.coordinates}
      weatherTemperature={weather?.temperature}
      weatherUnit={weather?.unit}
    >
      <div className="min-h-screen bg-gradient-to-b from-[hsl(var(--background))] to-[hsl(var(--card))]">
        <ResponsiveContainer maxWidth="2xl" padding="md">

          <div className={location ? 'sr-only' : undefined}>
            {routedLocation ? (
              <h1 className="mb-3 font-mono text-lg font-bold uppercase tracking-wider text-primary sm:text-xl">
                {weather && !loading && !error ? `${weather.location} Weather` : 'Weather Forecast'}
              </h1>
            ) : heading}
          </div>

          <ForecastLocation
            key={routedLocation || citySlug}
            location={location}
            weather={loading ? undefined : weather ?? undefined}
            actions={!loading && !error && weather && (
              <SaveLocationButton
                weather={weather}
                cityName={routedLocation ? weather.location.split(',')[0].trim() : city.name}
                state={routedLocation ? undefined : city.state}
              />
            )}
          >
            <WeatherSearch
              onSearch={handleSearch}
              onLocationSearch={handleLocationSearch}
              isLoading={loading}
              error={error}
              hideLocationButton
            />
            {error && !loading && (
              <button
                type="button"
                onClick={retry}
                className="mr-4 min-h-11 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                Retry forecast
              </button>
            )}
            {!routedLocation && climateGuide && (
              <a href="#city-climate-guide" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">
                Read the climate guide for {city.name}
              </a>
            )}
          </ForecastLocation>

          {/* Keep the guide below the initial viewport while weather loads.
              A fixed 480px slot lets it briefly paint on tall desktop screens
              before the full forecast pushes it down. */}
          <div className="min-h-[max(480px,100vh)]">
            {loading && <WeatherLoading />}

            {weather && !loading && !error && (
              <div id="live-weather" className="scroll-mt-24">
                <WeatherDisplay
                  hubLocation={hubLocation}
                  weather={weather}
                  theme={theme || 'nord'}
                  selectedDay={selectedDay}
                  onDayClick={toggleDay}
                  precipitation={precipitation}
                />
              </div>
            )}
          </div>

          {!routedLocation && climateGuide ? <div className="mt-4">{climateGuide}</div> : null}
        </ResponsiveContainer>
      </div>
    </PageWrapper>
  )
}
