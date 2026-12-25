import Link from 'next/link'
import { ArrowUpRight, Radar } from 'lucide-react'
import { getWeatherJourneyLinks } from '@/lib/weather/journey'
import type { ReactElement, ReactNode } from 'react'
import type { WeatherData } from '@/lib/types'

interface ForecastDiscoveryProps {
  weather: Pick<WeatherData, 'location' | 'coordinates' | 'timezone'>
  children?: ReactNode
}

/** Uses the viewed place without loading a second map or forecast. */
export function ForecastDiscovery({ weather, children }: ForecastDiscoveryProps): ReactElement {
  const links = getWeatherJourneyLinks(weather)
  return (
    <aside aria-label="Explore your weather" className="forecast-discovery">
      {children}
      <Link href={links.radar} className="forecast-discovery-card group">
        <Radar className="radar-symbol" size={42} strokeWidth={1.5} aria-hidden="true" />
        <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-primary">
          Explore local radar <ArrowUpRight size={16} aria-hidden="true" />
        </h2>
        <p className="text-sm text-muted-foreground">Track precipitation around {weather.location}.</p>
      </Link>
    </aside>
  )
}
