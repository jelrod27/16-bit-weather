'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import ForecastIcon from '@/components/weather-icon-modern'
import { formatLocationTimeWithZone } from '@/lib/format-location-time'
import { getForecastBrief } from '@/lib/weather/forecast-brief'
import type { WeatherData } from '@/lib/types'

interface ForecastBriefProps {
  weather: Pick<WeatherData, 'hourlyForecast' | 'location' | 'timezone' | 'unit'>
  hourlyHref: string
}

export function ForecastBrief({ weather, hourlyHref }: ForecastBriefProps): React.JSX.Element {
  // ForecastBrief first mounts with client-loaded weather. Reserve the hourly row immediately.
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = (): void => setNow(Date.now())
    const timer = window.setInterval(tick, 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const brief = getForecastBrief(weather.hourlyForecast ?? [], now)
  const { timeZone, hourFormat } = useMemo(() => {
    const zone = weather.timezone || 'UTC'
    const forZone = (timeZone: string) => ({
      timeZone, hourFormat: new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric' }),
    })
    try { return forZone(zone) } catch { return forZone('UTC') }
  }, [weather.timezone])
  const range = (low: number, high: number): string => Math.round(low) === Math.round(high)
    ? String(Math.round(low)) : `${Math.round(low)}–${Math.round(high)}`

  return (
    <section aria-label="Next few hours" className="forecast-brief">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="forecast-title">Next few hours</h2>
        <p className="sr-only">{weather.location}</p>
        {brief && <p className="text-[13px] font-medium leading-relaxed text-muted-foreground">
          {formatLocationTimeWithZone(brief.hours[0].dt * 1000, timeZone)} – {formatLocationTimeWithZone(brief.hours[brief.hours.length - 1].dt * 1000, timeZone)}
          {timeZone === 'UTC' && weather.timezone !== 'UTC' ? ' (location time zone unavailable)' : ''}
        </p>}
      </div>
      {brief ? <>
        <ol className="brief-hours" aria-label="Upcoming hours">
          {brief.hours.map(hour => (
            <li key={hour.dt}>
              <time dateTime={new Date(hour.dt * 1000).toISOString()}>
                {hourFormat.format(hour.dt * 1000)}
              </time>
              <span className="flex h-6 items-center">
                {hour.condition && !/unknown|unavailable/i.test(hour.condition)
                  ? <ForecastIcon condition={hour.condition} isNight={hour.isDay === false} className="w-7" />
                  : <span aria-label="Conditions unavailable">—</span>}
              </span>
              <b>{hour.temp != null && Number.isFinite(hour.temp) ? `${Math.round(hour.temp)}°` : '—'}</b>
            </li>
          ))}
        </ol>
        <dl className="text-sm">
          <div>
            <dt className="text-muted-foreground">Precipitation chance</dt>
            <dd>{brief.precipitation ? `${range(brief.precipitation.low, brief.precipitation.high)}%` : 'Unavailable'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Temperature</dt>
            <dd>{brief.temperature ? `${range(brief.temperature.low, brief.temperature.high)}${weather.unit}` : 'Unavailable'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Highest hourly wind</dt>
            <dd>{brief.windHigh !== null ? <>{Math.round(brief.windHigh)} <span>{weather.unit === '°C' ? 'km/h' : 'mph'}</span></> : 'Unavailable'}</dd>
          </div>
        </dl>
      </> : <p className="my-3 text-sm text-muted-foreground">A recent hourly outlook is unavailable. Check the detailed forecast for available periods.</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Link prefetch={false} href={hourlyHref} className="inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Hourly details <ArrowRight size={14} aria-hidden="true" /></Link>
        <Link prefetch={false} href={`${hourlyHref}#outdoor-planner`} className="inline-flex min-h-11 items-center rounded text-sm font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Outdoor planner</Link>
      </div>
    </section>
  )
}
