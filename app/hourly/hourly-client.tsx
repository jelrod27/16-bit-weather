"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { WeatherJourney } from "@/components/weather-journey"
import { OutdoorPlanner } from "@/components/outdoor-planner"
import { formatLocationTime } from "@/lib/format-location-time"
import { useTheme } from "@/components/theme-provider"
import { useLocationContext } from "@/components/location-context"
import { ForecastLocation } from "@/components/weather/forecast-location"
import WeatherSearch from "@/components/weather-search"
import { useAuth } from "@/lib/auth"
import { fetchHourlyWeather } from "@/lib/weather"
import { formatCoordinateParam, parseCoordinatePair } from "@/lib/utils/coordinates"
import HourlyForecast from "@/components/hourly-forecast"
import { resolveUnitSystem } from "@/lib/preferences/resolve"
import { userCacheService } from "@/lib/user-cache-service"
import { weatherSessionCache } from "@/lib/weather-session-cache"
import { locationInputToSlug } from "@/lib/city-slug"
import type { HourlyWeather } from "@/lib/weather/open-meteo-adapter"

export default function HourlyClient(): React.JSX.Element {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { theme } = useTheme()
  const { preferences } = useAuth()
  const { currentLocation, locationInput } = useLocationContext()
  const [viewedLocation] = useState(() => currentLocation || locationInput)
  const [savedLocation, setSavedLocation] = useState<string | null>(null)
  const [weather, setWeather] = useState<HourlyWeather | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedHour, setSelectedHour] = useState<number | null>(null)
  const [retry, setRetry] = useState(0)
  const lat = searchParams.get('lat')
  const lon = searchParams.get('lon')
  const city = searchParams.get('city')?.trim()
  const hasCoordinates = lat !== null || lon !== null
  const point = parseCoordinatePair(lat, lon)
  const query = hasCoordinates
    ? point ? `${formatCoordinateParam(point.lat)},${formatCoordinateParam(point.lon)}` : ''
    : city || viewedLocation || savedLocation || ''
  const unitSystem = resolveUnitSystem(preferences, userCacheService.getUnitSystem())
  const locationReady = Boolean(query) || savedLocation !== null || hasCoordinates

  useEffect(() => {
    if (!hasCoordinates && !city && !viewedLocation) {
      setSavedLocation(weatherSessionCache.getLastDisplayed()?.location ?? '')
    }
  }, [hasCoordinates, city, viewedLocation])

  useEffect(() => {
    let cancelled = false
    if (!locationReady) return
    if (!query) {
      setWeather(null)
      setError(hasCoordinates ? 'These coordinates are invalid. Search for a location below.' : null)
      setLoading(false)
      return
    }
    setError(null)
    const cached = hasCoordinates ? weatherSessionCache.getHourly(query, unitSystem) : null
    setWeather(cached)
    setLoading(!cached)
    if (cached) return
    void fetchHourlyWeather(query, unitSystem).then((data) => {
      if (cancelled) return
      weatherSessionCache.rememberHourly(data)
      setWeather(data)
    }).catch((err) => {
      if (!cancelled) {
        console.error('[Hourly]', err)
        setWeather(null)
        setError('Hourly forecast unavailable. Retry or search for another location.')
      }
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [query, unitSystem, retry, locationReady, hasCoordinates])

  const forecastName = city || (!hasCoordinates ? query : '') || weather?.location
  const coordinates = weather?.coordinates
  const returnQuery = coordinates && Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lon)
    ? `${coordinates.lat},${coordinates.lon}` : query
  const forecastHref = forecastName
    ? `/weather/${locationInputToSlug(forecastName)}?${new URLSearchParams({ location: returnQuery })}` : '/'

  const hourDetail = weather?.hourlyForecast?.find(hour => hour.dt === selectedHour) ?? weather?.hourlyForecast?.[0]

  useEffect(() => {
    if (weather?.hourlyForecast?.length && window.location.hash === '#outdoor-planner') {
      document.getElementById('outdoor-planner')?.scrollIntoView()
    }
  }, [weather])

  const back = <Link href={forecastHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary">Back to forecast</Link>
  return (
    <div className="mx-auto max-w-6xl space-y-3 px-4 py-3">
      {!weather && back}
      <h1 className={weather ? 'sr-only' : 'text-3xl font-semibold tracking-tight'}>48-Hour Forecast</h1>
      <ForecastLocation key={query} location={weather?.location} actions={back}>
        <WeatherSearch
          onSearch={(value) => {
            const name = value.trim()
            if (name) router.push(`/hourly?${new URLSearchParams({ city: name })}`)
          }}
          isLoading={loading}
          hideLocationButton
        />
      </ForecastLocation>
      {loading ? (
        <p role="status" className="flex items-center gap-3 font-mono"><Loader2 className="animate-spin" />Loading hourly forecast...</p>
      ) : error ? (
        <div role="alert" className="space-y-3 font-mono">
          <p>{error}</p>
          {query && <button className="underline text-primary" onClick={() => setRetry((value) => value + 1)}>Retry hourly forecast</button>}
        </div>
      ) : !query ? (
        <p className="font-mono">Choose a location to see its hourly forecast.</p>
      ) : !weather?.hourlyForecast?.length ? (
        <div className="space-y-3 font-mono">
          <p>Hourly forecast data is unavailable for this location.</p>
          <button className="underline text-primary" onClick={() => setRetry((value) => value + 1)}>Retry hourly forecast</button>
        </div>
      ) : (
        <>
          <WeatherJourney weather={weather} active="hourly" />
          <HourlyForecast hourly={weather.hourlyForecast} theme={theme} tempUnit={weather.unit} timezone={weather.timezone} maxHours={48} selectedHour={hourDetail?.dt} onSelectHour={setSelectedHour} />
          {hourDetail && <section id="selected-hour-details" tabIndex={-1} aria-label="Selected hour details" className="scroll-mt-[26rem] rounded-lg border border-border bg-card p-4 focus-visible:outline-2 focus-visible:outline-ring">
            <h2 className="text-xl font-semibold tracking-tight">{formatLocationTime(hourDetail.dt * 1000, weather.timezone || 'UTC', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })} · {hourDetail.condition}</h2>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-3 sm:gap-x-16">
              {hourDetail.temp !== null && Number.isFinite(hourDetail.temp) && <div><dt className="text-xs text-muted-foreground">Temperature</dt><dd className="text-xl tabular-nums">{Math.round(hourDetail.temp)}{weather.unit}</dd></div>}
              {Number.isFinite(hourDetail.precipChance) && <div><dt className="text-xs text-muted-foreground">Precipitation chance</dt><dd className="text-xl tabular-nums">{hourDetail.precipChance}%</dd></div>}
              {hourDetail.windSpeed != null && Number.isFinite(hourDetail.windSpeed) && <div><dt className="text-xs text-muted-foreground">Wind</dt><dd className="text-xl tabular-nums">{Math.round(hourDetail.windSpeed)} {weather.unit === '°C' ? 'km/h' : 'mph'}</dd></div>}
            </dl>
            <p className="mt-4 text-sm text-muted-foreground">Precipitation probability covers the hour ending at this time. It is a chance of rain or snow, not a guarantee.</p>
          </section>}
          <OutdoorPlanner weather={weather} onSelectHour={setSelectedHour} />
        </>
      )}
    </div>
  )
}
