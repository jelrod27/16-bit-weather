"use client"

import { useEffect, useMemo, useState } from 'react'
import { Sunrise, Sunset } from 'lucide-react'
import { MetricInfoTooltip } from '@/components/metric-info-tooltip'
import { Card } from '@/components/ui/card'
import { getIconType } from '@/components/weather-icon-modern'
import { ForecastScene } from '@/components/weather/forecast-scene'
import { PixelTemperature } from '@/components/weather/pixel-temperature'
import { formatLocationTime } from '@/lib/format-location-time'
import { forecastLandscape } from '@/lib/weather/forecast-landscape'
import { getFeelsLike } from '@/lib/weather/current-readings'
import { getTodayForecast } from '@/lib/weather/daily-forecast'
import { isNightAtLocation } from '@/lib/weather/hero-utils'
import type { WeatherData } from '@/lib/types'

interface HeroWeatherCardProps {
  weather: WeatherData
}

export function HeroWeatherCard({ weather }: HeroWeatherCardProps): React.JSX.Element {
  const { condition, temperature, description, timezone, unit, sunrise, sunset } = weather
  // A zone identifier may name a different city than the selected pin.
  const zoneLabel = useMemo(() => {
    if (!timezone) return null
    try {
      return new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longGeneric' })
        .formatToParts().find(part => part.type === 'timeZoneName')?.value
    } catch {
      return null
    }
  }, [timezone])
  const today = getTodayForecast(weather)
  const { feelsLike, feelsLikeDelta } = getFeelsLike(weather)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = (): void => setNow(Date.now())
    const id = window.setInterval(tick, 30_000)
    return () => window.clearInterval(id)
  }, [])
  const night = isNightAtLocation(weather.hourlyForecast, now)
  const summary = description || condition || 'Unknown'
  const hasTemp = Number.isFinite(temperature)

  return (
    <Card className="hero-weather-card flex flex-col overflow-hidden">
      <div className="forecast-landscape">
        <ForecastScene area={forecastLandscape(weather.coordinates)} kind={/unknown|unavailable/i.test(summary) ? null : getIconType(summary)} night={night} />
        <div className="forecast-readout relative [overflow-wrap:anywhere]">
          {timezone ? (
            <p data-testid="location-local-time" className="text-xs text-[#c5e1ff] sm:text-sm">
              <span className="sr-only">Local time </span>
              {formatLocationTime(now, timezone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}
            </p>
          ) : null}
          {hasTemp
            ? <PixelTemperature value={temperature} unit={unit} />
            : <p data-testid="temperature-value" className="my-4 text-5xl">N/A</p>}
          <h2 className="text-xl font-semibold leading-tight first-letter:uppercase sm:text-[1.75rem]">
            {summary}
            {description && condition && !description.toLowerCase().includes(condition.toLowerCase()) &&
              <span className="inline-block text-sm font-normal text-[#c5e1ff] ml-1.5">({condition})</span>}
          </h2>
        </div>
        <dl className="relative flex flex-wrap gap-x-3 gap-y-1 text-sm sm:gap-x-5 text-[#c5e1ff] tabular-nums sm:text-base">
          {feelsLike != null && <div className="flex gap-1.5"><dt>Feels like</dt><dd className="font-bold text-white">{feelsLike}°{feelsLikeDelta ? (feelsLikeDelta > 0 ? ' ↑' : ' ↓') : ''}</dd></div>}
          {today && <>
            <div className="flex gap-1.5"><dt>High</dt><dd className="font-bold text-white">{Math.round(today.highTemp)}°</dd></div>
            <div className="flex gap-1.5"><dt>Low</dt><dd className="font-bold text-white">{Math.round(today.lowTemp)}°</dd></div>
          </>}
        </dl>
      </div>
      <section aria-label="Sun times" className="relative flex flex-wrap items-center gap-x-3 gap-y-1 py-3 pl-4 pr-10 text-xs sm:gap-x-5 sm:pl-7 sm:text-sm">
        <span className="inline-flex flex-wrap items-center gap-1"><Sunrise size={17} className="text-[#ffd187]" aria-hidden="true" />Sunrise <b className="text-white">{sunrise && sunrise !== 'N/A' ? sunrise : 'Unavailable'}</b></span>
        <span className="inline-flex flex-wrap items-center gap-1"><Sunset size={17} className="text-[#ffd187]" aria-hidden="true" />Sunset <b className="text-white">{sunset && sunset !== 'N/A' ? sunset : 'Unavailable'}</b></span>
        {zoneLabel && <span title={timezone} className="min-w-0 [overflow-wrap:anywhere]">{zoneLabel}</span>}
        <MetricInfoTooltip metricId="sun-times" timeZone={timezone} />
      </section>
    </Card>
  )
}
