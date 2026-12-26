"use client"

/**
 * 16-Bit Weather Platform - v1.0.0
 *
 * Shared Weather Display Component
 * Used by both the homepage and city weather pages for consistent layouts
 */

import React, { useSyncExternalStore } from "react"
import Link from "next/link"
import { Moon } from 'lucide-react'
import dynamic from 'next/dynamic'
import HappeningNowCard from '@/components/home/happening-now-card'
import { SEVERITY_ACCENT, useHomeHubData } from '@/hooks/use-home-hub-data'
import type { HubUserLocation } from '@/lib/home/hub-utils'
import { cn } from "@/lib/utils"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { MetricInfoTooltip } from "@/components/metric-info-tooltip"
import { themeTokens } from '@/lib/theme-tokens'
import { WeatherJourney } from "@/components/weather-journey"
import { getWeatherJourneyLinks } from "@/lib/weather/journey"
import { ForecastBrief } from "@/components/forecast-brief"
import { HeroWeatherCard } from "@/components/hero-weather-card"
import { LazyForecast, LazyForecastDetails } from "@/components/lazy-weather-components"
import { AirQualityDisplay } from "@/components/air-quality-display"
import { MoonPhaseIcon } from '@/components/moon-phase-icon'
import { CurrentConditions } from '@/components/weather/current-conditions'
import { ForecastDiscovery } from '@/components/weather/forecast-discovery'
import { DEFAULT_THEME } from '@/lib/theme-config'

import type { ThemeType } from '@/lib/theme-config'
import type { WeatherData } from '@/lib/types'

const HomeHub = dynamic(() => import('@/components/home/home-hub'), { ssr: false })

interface WeatherDisplayProps {
  hubLocation?: HubUserLocation | null
  weather: WeatherData
  theme: string
  selectedDay: number | null
  onDayClick: (index: number) => void
  precipitation?: { rain24h: number; snow24h: number } | null
}

// Match the visual breakpoint so keyboard order follows each layout, with one sidebar mounted.
const DISCOVERY_MEDIA = '(min-width: 1200px)'
function subscribeDiscoveryLayout(onChange: () => void): () => void {
  const media = window.matchMedia?.(DISCOVERY_MEDIA)
  media?.addEventListener('change', onChange)
  return () => media?.removeEventListener('change', onChange)
}
function isDesktopDiscovery(): boolean { return window.matchMedia?.(DISCOVERY_MEDIA).matches ?? false }
function serverDiscoveryLayout(): boolean { return false }

export function WeatherDisplay({ hubLocation, ...panels }: WeatherDisplayProps): React.JSX.Element {
  const { weather } = panels
  const hub = useHomeHubData(hubLocation)
  const { alerts } = hub
  return (
    <div className="weather-layout font-sans">
      <div className="weather-layout-journey">
        <WeatherJourney weather={weather} active="forecast" />
        {hubLocation && (
          <HappeningNowCard
            {...alerts}
            accentColor={alerts.severity ? SEVERITY_ACCENT[alerts.severity] ?? '#64748b' : '#64748b'}
          />
        )}
      </div>
      <ForecastPanels {...panels} />
      {hubLocation && <HomeHub data={hub} userLocation={hubLocation} className="col-span-full" />}
    </div>
  )
}

// Alerts, headlines and stargazing finish independently. Keep these updates
// from rebuilding every hour, day and metric in the forecast.
const ForecastPanels = React.memo(function ForecastPanels({
  weather,
  theme,
  selectedDay,
  onDayClick,
  precipitation,
}: Omit<WeatherDisplayProps, 'hubLocation'>): React.JSX.Element {
  const desktopDiscovery = useSyncExternalStore(subscribeDiscoveryLayout, isDesktopDiscovery, serverDiscoveryLayout)
  const illumination = weather.moonPhase?.illumination
  const hasIllumination = illumination != null && Number.isFinite(illumination) && illumination >= 0 && illumination <= 100
  const hasMoonPhase = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'third quarter', 'waning crescent'].includes(weather.moonPhase?.phase?.trim().toLowerCase() ?? '')
  const themeClasses = themeTokens.weather

  const { hourly: hourlyHref } = getWeatherJourneyLinks(weather)

  return (
    <>
      <div className="weather-layout-main space-y-2 sm:space-y-3">
        <HeroWeatherCard weather={weather} />
        {!desktopDiscovery && <ForecastBrief weather={weather} hourlyHref={hourlyHref} />}
      </div>
      {desktopDiscovery && <ForecastDiscovery weather={weather}>
        <ForecastBrief weather={weather} hourlyHref={hourlyHref} />
      </ForecastDiscovery>}
      <div className="weather-layout-details space-y-4">
        <ForecastWeek
          days={weather.forecast}
          country={weather.country}
          unit={weather.unit}
          onDayClick={onDayClick}
          selectedDay={selectedDay}
        />

      <div className="space-y-4">
        <CurrentConditions weather={weather} theme={theme} precipitation={precipitation} />

        <div className="grid grid-cols-1 items-stretch gap-2 lg:grid-cols-2 lg:gap-4">
            <AirQualityDisplay
              aqi={weather.aqi}
              pending={weather.environmentPending}
              theme={(theme || DEFAULT_THEME) as ThemeType}
              pollutants={weather.pollutants}
            />

            {/* Moon Phase */}
            <Card className="moon-panel relative flex min-w-0 flex-col border border-border bg-card shadow-sm [overflow-wrap:anywhere]">
              <MetricInfoTooltip metricId="moon-phase" />
              <CardHeader className="px-4 pt-3.5 pb-0">
                <h2 className="flex min-h-6 items-center justify-center gap-1.5 text-xs font-semibold leading-none uppercase tracking-widest text-muted-foreground">
                  <Moon size={14} className="shrink-0 text-primary" aria-hidden="true" />
                  Moon Phase
                </h2>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col px-4 pt-1 pb-3">
                {!weather.moonPhase ? <div className="moon-empty">
                  <p className="text-sm text-muted-foreground">Moon information unavailable</p>
                  <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4" href="/education/glossary#moon-phase">
                    Learn about moon phases
                  </Link>
                </div> : <>
                <div className="flex min-h-12 items-center justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <p className={cn("text-lg font-bold", themeClasses.text)}>{weather?.moonPhase?.phase || 'Unknown'}</p>
                    <p className={cn("text-xs", themeClasses.secondaryText)}>
                      {hasIllumination ? `${illumination}% illuminated` : 'Illumination unavailable'}
                    </p>
                  </div>
                  {hasMoonPhase && hasIllumination && <MoonPhaseIcon
                    phase={weather.moonPhase.phase}
                    illumination={illumination}
                    size={48}
                    className="flex-shrink-0"
                  />}
                </div>
                {hasIllumination && <Progress
                  aria-label="Moon illumination"
                  value={illumination}
                  className="h-1.5 mt-2"
                  indicatorColor="#EBCB8B"
                />}
                {(weather.moonPhase.observingNight || weather.moonPhase.timeZone) && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {[weather.moonPhase.observingNight, weather.moonPhase.timeZone].filter(Boolean).join(' · ')}
                  </p>
                )}
                <div className="mt-auto pt-2">
                  <div className={cn("grid gap-x-2 gap-y-1 border-t border-border pt-2 text-xs sm:grid-cols-2", themeClasses.secondaryText)}>
                    <p>Moonset: {weather?.moonPhase?.nextMoonset || 'N/A'}</p>
                    <p>Full: {weather?.moonPhase?.nextFullMoon || 'N/A'}</p>
                  </div>
                </div>
                </>}
              </CardContent>
            </Card>
        </div>
      </div>

      </div>
      {!desktopDiscovery && <ForecastDiscovery weather={weather} />}
    </>
  )
})

// Keep the week strip from rendering again when air quality or rainfall arrives.
const ForecastWeek = React.memo(function ForecastWeek({
  days, country, unit, onDayClick, selectedDay,
}: Pick<WeatherDisplayProps, 'selectedDay' | 'onDayClick'> & Pick<WeatherData, 'country' | 'unit'> & {
  days: WeatherData['forecast']
}): React.JSX.Element {
  const forecast = (days ?? []).map(day => ({ ...day, country: country || 'US' }))
  return forecast.length > 0 ? (
    <LazyForecast
      tempUnit={unit}
      forecast={forecast}
      onDayClick={onDayClick}
      selectedDay={selectedDay}
    >
      <LazyForecastDetails forecast={forecast} tempUnit={unit} selectedDay={selectedDay} />
    </LazyForecast>
  ) : (
    <p className="rounded-lg bg-card p-4 text-center text-muted-foreground">No forecast data available</p>
  )
})
