import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'Blizzard Warnings, Snow & Ice Forecast',
  description: 'Active NWS blizzard warnings and winter storm alerts, WPC snow and ice probabilities, regional winter impacts, and local 72-hour forecasts across the contiguous United States.',
  keywords: 'blizzard warning, winter storm warning, winter forecast, snow forecast, ice forecast, WPC snow probability, winter storm impacts, NWS local forecast, winter weather alerts',
  openGraph: {
    title: 'Blizzard Warnings, Snow & Ice Forecast',
    description: 'Active NWS blizzard warnings, WPC snow and ice probabilities, winter impacts, and local 72-hour forecasts for the contiguous United States.',
    url: 'https://www.16bitweather.co/winter',
    siteName: '16 Bit Weather',
    images: [{ url: '/api/og?title=Winter+Forecast&subtitle=Blizzard+Warnings+%C2%B7+Snow+%26+Ice', width: 1200, height: 630, alt: 'Winter Forecast - 16 Bit Weather' }],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Blizzard Warnings, Snow & Ice Forecast',
    description: 'Active NWS blizzard warnings, snow and ice probabilities, winter impacts, and local 72-hour forecasts.',
    images: ['/api/og?title=Winter+Forecast&subtitle=Blizzard+Warnings+%C2%B7+Snow+%26+Ice'],
  },
  alternates: { canonical: 'https://www.16bitweather.co/winter' },
}

export default function WinterLayout({ children }: { children: ReactNode }): ReactNode {
  return children
}
