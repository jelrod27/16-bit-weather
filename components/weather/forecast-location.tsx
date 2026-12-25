"use client"

import { useId, useRef, useState } from 'react'
import { Search, Share2, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import { getTodayForecast } from '@/lib/weather/daily-forecast'
import type { ReactNode } from 'react'
import type { WeatherData } from '@/lib/types'

const ShareWeatherModal = dynamic(() => import('@/components/share-weather-modal'))

interface ForecastLocationProps {
  location?: string
  weather?: WeatherData
  actions?: ReactNode
  children: ReactNode
}

/** Keep the complete search form available when a place is selected. */
export function ForecastLocation({ location, weather, actions, children }: ForecastLocationProps): React.JSX.Element {
  const [sharing, setSharing] = useState(false)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLDivElement>(null)
  const id = useId()
  const today = weather?.forecast && getTodayForecast(weather)

  const label = location?.replace(/, US$/, '') || location
  // If a GPS result arrives while the visitor types, keep their input mounted.
  const showSearch = !location || open

  return (
    <div className="forecast-location">
      {location && label && <div className="flex flex-wrap items-center justify-between gap-x-1 sm:gap-x-3">
        <button
          type="button"
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-md text-left text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-primary sm:gap-3 sm:text-[1.75rem]"
          ref={trigger}
          aria-expanded={open}
          title={location}
          aria-controls={id}
          onClick={() => {
            setOpen(!open)
            if (!open) requestAnimationFrame(() => {
              const input = search.current?.querySelector('input')
              input?.focus()
              input?.select()
            })
          }}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
          <span className="sr-only">{location.slice(label.length)}</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-primary/30 bg-card px-1.5 py-1 sm:px-2 text-sm font-semibold tracking-normal text-primary hover:bg-muted">
            {open ? <X aria-hidden="true" size={15} /> : <Search aria-hidden="true" size={15} />}
            <span>
              <span>{open ? 'Close' : 'Change'}</span>
              <span className="max-sm:sr-only">{open ? ' search' : ' location'}</span>
            </span>
          </span>
        </button>
        <div className="forecast-actions flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">
          {actions}
          {weather && today && Number.isFinite(weather.temperature) && (
            <>
              <button
                type="button"
                aria-label="Share weather"
                aria-haspopup="dialog"
                className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary hover:bg-muted"
                onClick={() => setSharing(true)}
              >
                <Share2 size={16} aria-hidden="true" />
                Share
              </button>
              {sharing && <ShareWeatherModal
                isOpen={sharing}
                onClose={() => setSharing(false)}
                weatherData={{
                  location, temperature: weather.temperature, unit: weather.unit, condition: weather.condition,
                  highTemp: Math.round(today.highTemp), lowTemp: Math.round(today.lowTemp),
                }}
              />}
            </>
          )}
        </div>
      </div>}
      <div
        id={id}
        ref={search}
        hidden={!showSearch}
        onInput={() => setOpen(true)}
        onKeyDown={event => {
          if (location && event.key === 'Escape') {
            setOpen(false)
            trigger.current?.focus()
          }
        }}
      >
        {showSearch && children}
      </div>
    </div>
  )
}
