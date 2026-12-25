import Link from 'next/link'
import { BookOpen, Clock3, CloudSun, Radar } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getWeatherJourneyLinks, getReadYourSkyHref } from '@/lib/weather/journey'
import type { WeatherData } from '@/lib/types'

interface WeatherJourneyProps {
  weather: Pick<WeatherData, 'location' | 'coordinates' | 'timezone'>
  active: 'forecast' | 'hourly'
}

export function WeatherJourney({ weather, active }: WeatherJourneyProps): React.JSX.Element {
  const links = getWeatherJourneyLinks(weather)
  const currentHref = links[active]
  const radarParams = new URLSearchParams(links.radar.split('?')[1])
  radarParams.set('returnTo', currentHref)
  const items = [
    { label: 'Forecast', icon: CloudSun, key: 'forecast', href: links.forecast },
    { label: 'Hourly', icon: Clock3, key: 'hourly', href: links.hourly },
    { label: 'Radar', icon: Radar, key: 'radar', href: `/radar?${radarParams}` },
    { label: 'Read your sky', icon: BookOpen, key: 'learn', href: getReadYourSkyHref(weather, currentHref) },
  ]
  return (
    <nav aria-label={`Weather views for ${weather.location}`} className="weather-views border-b border-border">
      <ul className="grid grid-cols-2 min-[360px]:flex min-[360px]:flex-wrap justify-between sm:justify-start sm:gap-x-7 text-sm">
        {items.map(item => <li key={item.key}><Link prefetch={false} href={item.href} aria-current={active === item.key ? 'page' : undefined} className={cn('inline-flex min-h-11 items-center border-b-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring', active === item.key ? 'border-primary font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-primary')}><item.icon size={16} aria-hidden="true" className="mr-1.5 hidden sm:block" />{item.label}</Link></li>)}
      </ul>
    </nav>
  )
}
