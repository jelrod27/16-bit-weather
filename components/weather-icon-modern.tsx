"use client"

import { ForecastGlyph, type IconType } from './weather/forecast-icon'
import { cn } from '@/lib/utils'

export interface WeatherIconModernProps {
  /** Weather condition string (e.g., 'clear', 'rain', 'thunderstorm') */
  condition: string
  /** Whether it's nighttime (affects sun/moon icons) */
  isNight?: boolean
  /** Icon size in pixels */
  size?: number
  /** Additional CSS classes */
  className?: string
}

/**
 * Maps weather condition strings to our icon types
 */
export function getIconType(condition: string): IconType {
  const cond = condition.toLowerCase()

  // Thunderstorm conditions
  if (cond.includes('thunder') || cond.includes('storm')) {
    return 'thunderstorm'
  }

  // Snow conditions
  if (cond.includes('snow') || cond.includes('sleet') || cond.includes('blizzard') || cond.includes('flurr')) {
    return 'snow'
  }

  // Rain conditions (check before drizzle since "light rain" should still be rain)
  if (cond.includes('rain') || cond.includes('shower')) {
    return 'rain'
  }

  // Drizzle
  if (cond.includes('drizzle')) {
    return 'drizzle'
  }

  // Fog/Mist/Haze
  if (cond.includes('fog') || cond.includes('mist') || cond.includes('haze') || cond.includes('smoke') || cond.includes('dust') || cond.includes('sand') || cond.includes('ash')) {
    return 'fog'
  }

  // Partly cloudy (check before cloudy)
  if (cond.includes('partly') || cond.includes('few clouds') || cond.includes('scattered')) {
    return 'partly-cloudy'
  }

  // Cloudy/Overcast
  if (cond.includes('cloud') || cond.includes('overcast') || cond.includes('broken')) {
    return 'cloudy'
  }

  // Clear/Sunny
  if (cond.includes('clear') || cond.includes('sunny')) {
    return 'clear'
  }

  // Default to partly cloudy
  return 'partly-cloudy'
}

/** One accessible, scalable icon for current, daily and hourly conditions. */
export default function WeatherIconModern({
  condition,
  isNight = false,
  size,
  className
}: WeatherIconModernProps): React.JSX.Element | null {
  if (!condition || /unknown|unavailable/i.test(condition)) return null
  return (
    <svg
      className={cn('weather-icon-modern', className)}
      width={size}
      height={size}
      viewBox="0 0 40 34"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Weather: ${condition}${isNight ? ' (night)' : ''}`}
    >
      <ForecastGlyph kind={getIconType(condition)} night={isNight} />
    </svg>
  )
}
