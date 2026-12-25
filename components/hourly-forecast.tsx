"use client"

/**
 * 16-Bit Weather Platform - v1.0.0
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Use Limitation: 5 users
 * See LICENSE file for full terms
 *
 * BETA SOFTWARE NOTICE:
 * This software is in active development. Features may change.
 * Report issues: https://github.com/jelrod27/Weather-application-/issues
 */

import { useEffect, useRef, useState } from "react"
import Link from 'next/link'
import { ChevronRight, Droplets } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { formatLocationTime } from '@/lib/format-location-time'
import ForecastIcon from "./weather-icon-modern"
import type { ThemeType } from "@/lib/theme-config"
import type { EnhancedHourlyForecast } from '@/lib/types'

export type HourlyForecastData = EnhancedHourlyForecast;

interface HourlyForecastProps {
  hourly: HourlyForecastData[];
  theme?: ThemeType; // Kept for API compat
  tempUnit?: string;
  timezone?: string;
  maxHours?: number;
  moreHref?: string;
  selectedHour?: number;
  onSelectHour?: (timestamp: number) => void;
}

export default function HourlyForecast({
  hourly,
  tempUnit = '°F',
  timezone = 'UTC',
  maxHours = 24,
  moreHref,
  selectedHour,
  onSelectHour,
}: HourlyForecastProps): React.JSX.Element | null {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  /** Client-only clock so server and client agree on first paint (no hydration mismatch for "NOW"). */
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
  }, []);

  // Scroll only the hours, keeping the surrounding page and planner in place.
  useEffect(() => {
    const container = scrollContainerRef.current
    const target = container?.querySelector(selectedHour === undefined ? '.current-hour' : `[data-hour="${selectedHour}"]`)
    if (!container || !target) return
    const bounds = container.getBoundingClientRect()
    const card = target.getBoundingClientRect()
    if (card.top < bounds.top || card.bottom > bounds.bottom) container.scrollTop += card.top - bounds.top
    if (card.left < bounds.left || card.right > bounds.right) container.scrollLeft += card.left - bounds.left
  }, [now, selectedHour])

  if (!hourly || hourly.length === 0) {
    return null;
  }

  // The forecast preview and dedicated hourly view choose their own window.
  const displayHours = hourly.slice(0, maxHours);

  return (
    <Card className="p-3 sm:p-4 dashboard-surface bg-card">
      <CardHeader className="p-0 flex-row flex-wrap items-center justify-between gap-x-2">
        <CardTitle className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
          Your day, hour by hour
        </CardTitle>
        <span className="text-xs text-muted-foreground">{timezone}</span>
        {moreHref && <Link href={moreHref} className="min-h-11 inline-flex items-center text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">View all hours →</Link>}
      </CardHeader>

      <CardContent className="p-0">
        <div className="hour-row py-2 text-xs text-muted-foreground sm:hidden" aria-hidden="true">
          <span className="col-span-2">Hour</span><span>Temp.</span><span className="col-span-2">Precip. chance</span>
        </div>
        <div
          ref={scrollContainerRef}
          className="max-h-80 overflow-auto sm:max-h-none sm:py-3 sm:px-1"
          style={{
            scrollbarWidth: 'thin',
            scrollbarColor: 'hsl(var(--primary)) transparent'
          }}
        >
          <div className="sm:flex sm:w-max">
            {displayHours.map((hour) => {
              const hourTime = new Date(hour.dt * 1000);
              const isCurrentHour =
                now !== null && hourTime.getTime() <= now && now < hourTime.getTime() + 3600000;

              return (
                <HourlyCard
                  key={hour.dt}
                  hour={hour}
                  isCurrentHour={isCurrentHour}
                  tempUnit={tempUnit}
                  timezone={timezone}
                  selected={selectedHour === hour.dt}
                  onSelect={onSelectHour ? () => onSelectHour(hour.dt) : undefined}
                />
              );
            })}
          </div>
        </div>

        {/* Scroll hint for mobile */}
        <div className="text-center mt-2 text-xs text-muted-foreground/90">
          Scroll for more hours · Times are local to the forecast
        </div>
      </CardContent>
    </Card>
  );
}

function HourlyCard({
  hour,
  isCurrentHour,
  tempUnit,
  timezone,
  selected,
  onSelect,
}: {
  hour: HourlyForecastData;
  isCurrentHour: boolean;
  tempUnit: string;
  timezone: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  // Provider labels use one fixed offset, which can differ after a DST change.
  const localTime = formatLocationTime(hour.dt * 1000, timezone, { hour: 'numeric' });
  const isMidnight = localTime === '12 AM';

  return (
    <Card
      data-hour={hour.dt}
      className={cn(
        "hourly-forecast-card hour-row relative tabular-nums sm:flex sm:w-28 sm:flex-col sm:items-center sm:justify-between sm:gap-2 sm:p-3",
        isCurrentHour && "current-hour text-primary",
        selected && "bg-secondary",
      )}
    >
      <div className="text-xs font-semibold sm:min-h-10 sm:text-center sm:text-sm">
        <span className="block">{localTime}</span>
        {isCurrentHour && <span className="block text-primary">NOW</span>}
        {isMidnight && <span className="block text-primary">{new Date(hour.dt * 1000).toLocaleDateString('en-US', { weekday: 'short', timeZone: timezone })}</span>}
      </div>
      <span className="w-6 sm:w-10">
        <ForecastIcon
          condition={hour.condition}
          isNight={hour.isDay !== undefined ? !hour.isDay : hour.icon?.endsWith('n')}
        />
      </span>
      <div className="text-sm font-bold sm:text-xl">
        {hour.temp !== null && Number.isFinite(hour.temp) ? `${Math.round(hour.temp)}${tempUnit}` : <span aria-label="Temperature unavailable">—</span>}
      </div>
      <div className="flex w-full items-center gap-1 text-xs sm:flex-wrap sm:justify-center sm:text-sm">
        <Droplets className="hidden size-4 text-primary sm:block" aria-hidden="true" />
        {hour.precipChance !== null && Number.isFinite(hour.precipChance) ? <>
          <span className="w-9 sm:w-auto">{hour.precipChance}%</span>
          <span className="hour-chance h-1.5 flex-1 bg-muted sm:flex-auto sm:basis-full" aria-hidden="true">
            <span className="block h-full bg-primary" style={{ width: `${hour.precipChance}%` }} />
          </span>
        </> : 'Chance unavailable'}
      </div>
      {onSelect && <button
        type="button"
        aria-pressed={selected}
        aria-controls="selected-hour-details"
        aria-label={`Details for ${formatLocationTime(hour.dt * 1000, timezone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric' })}`}
        onClick={onSelect}
        className="flex min-h-11 items-center justify-end text-xs font-semibold text-primary after:absolute after:inset-0 sm:underline sm:underline-offset-4"
      >
        <span className="hidden sm:inline">Details</span>
        <ChevronRight size={15} className="sm:hidden" aria-hidden="true" />
      </button>}
    </Card>
  )
}
