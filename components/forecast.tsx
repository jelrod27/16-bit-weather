"use client"

import { Fragment, useId, type ReactNode } from 'react'
import { ChevronRight, Droplet } from 'lucide-react'
import { Card } from '@/components/ui/card'
import ForecastIcon from '@/components/weather-icon-modern'
import { cn } from '@/lib/utils'
import { getPrecipSeverity } from '@/lib/weather/precip-utils'
import type { ForecastDay } from '@/lib/types'

interface ForecastProps {
  forecast: ForecastDay[]
  tempUnit?: string
  children?: ReactNode
  onDayClick?: (index: number) => void
  selectedDay?: number | null
}

export default function Forecast({ forecast, onDayClick, selectedDay, tempUnit = '°F', children }: ForecastProps) {
  const detailsId = useId()
  const days = forecast.slice(0, 7)
  const unit = tempUnit.replace('°', '')

  // Compare each day's span against the same weekly axis, even across zero.
  const readings = days.flatMap(day => [day.lowTemp, day.highTemp]).filter(Number.isFinite)
  const min = Math.min(...readings)
  const max = Math.max(...readings)
  const position = (value: number) => max === min ? 50 : 100 * (value - min) / (max - min)

  return (
    <Card className="forecast-panel dashboard-surface bg-card px-3 py-2 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 py-1 lg:mb-2">
        <h2 className="forecast-title lowercase">{days.length}-DAY FORECAST</h2>
        <span className="text-[13px] font-medium text-muted-foreground">Precip. · Low / High {tempUnit}</span>
      </div>
      <div className="week-strip lg:grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((day, index) => {
          // Keep the provider's local calendar date even if a day is missing.
          const parts = day.date?.split('-')
          const date = parts?.length === 3 ? `${Number(parts[1])}.${parts[2]}.${parts[0].slice(-2)}` : ''
          const chance = day.details?.precipitationChance
          const precip = getPrecipSeverity(chance)
          const expanded = selectedDay === index
          const high = Number.isFinite(day.highTemp) ? Math.round(day.highTemp) : null
          const low = Number.isFinite(day.lowTemp) ? Math.round(day.lowTemp) : null
          const probability = Number.isFinite(chance) ? `${chance}%` : null
          return (
            <Fragment key={day.date ?? index}>
              <button
                type="button"
                data-precip-tier={precip.tier}
                aria-expanded={expanded}
                aria-controls={expanded && children ? detailsId : undefined}
                onClick={() => onDayClick?.(index)}
                className="forecast-day-card relative min-w-0 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="font-bold">
                  <span className="sr-only">Forecast for </span>
                  <span aria-hidden="true" className="sm:hidden">{day.day.slice(0, 3)}</span>
                  <span className="sr-only sm:not-sr-only">{day.day}</span>
                  {date && <time dateTime={day.date} className="block text-[13px] font-medium leading-4 text-muted-foreground">{date}</time>}
                </span>
                <span aria-hidden="true" className="day-glyph w-7 lg:w-14"><ForecastIcon condition={day.condition} /></span>
                <span className="first-letter:uppercase [overflow-wrap:anywhere]">{day.description}</span>
                <span className="day-chance inline-flex items-center justify-end gap-1 font-semibold text-primary">
                  <span className="sr-only">Precipitation </span>
                  {probability && <Droplet className={cn('hidden size-3 lg:block', precip.tier === 'heavy' && 'fill-current')} aria-hidden="true" />}
                  {probability ?? <><span aria-hidden="true">—</span><span className="sr-only">unavailable</span></>}
                </span>
                <span className="flex w-full flex-wrap justify-between gap-y-1 font-bold lg:w-3/4 lg:text-lg">
                  <span className="text-muted-foreground"><span className="sr-only">Low </span>{low != null ? `${low}°` : "—"}<span className="sr-only">{unit}</span></span>
                  <span><span className="sr-only">High </span>{high != null ? `${high}°` : "—"}<span className="sr-only">{unit}</span></span>
                  {low != null && high != null && day.highTemp >= day.lowTemp && (
                    <span aria-hidden="true" className="day-range">
                      <span style={{ left: `${position(day.lowTemp)}%`, right: `${100 - position(day.highTemp)}%` }} />
                    </span>
                  )}
                </span>
                <ChevronRight size={14} aria-hidden="true" className="lg:hidden" />
              </button>
              {expanded && children && (
                <div id={detailsId} className="col-span-full min-w-0 lg:row-start-2">
                  {children}
                </div>
              )}
            </Fragment>
          )
        })}
      </div>
    </Card>
  )
}
