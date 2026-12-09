/**
 * 16-Bit Weather Platform - Radar Page Layout
 * SEO metadata for North America weather radar
 */

import type { Metadata } from 'next'
import { safeJsonLd } from '@/lib/utils'

// Force dynamic rendering to avoid edge function size limits
export const dynamic = 'force-dynamic'

const radarJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  "name": "Live & 3-Hour Future Weather Radar",
  "description": "Live animated precipitation radar with 15-minute rain nowcast, 3-hour CONUS NOAA HRRR future radar, and severe weather overlays.",
  "url": "https://www.16bitweather.co/radar",
  "applicationCategory": "WeatherApplication",
  "operatingSystem": "Any",
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "USD"
  }
}

export const metadata: Metadata = {
  // The root layout's title template appends the brand.
  title: 'Live & 3-Hour Future Weather Radar Map',
  description: 'Live animated precipitation radar with 15-minute rain nowcast, 3-hour CONUS NOAA HRRR future radar, and NWS alerts, SPC outlooks, and storm reports.',
  keywords: 'live weather radar, future radar, HRRR future radar, 3 hour radar forecast, 15 minute rain nowcast, precipitation map, storm tracker, severe weather radar',
  openGraph: {
    title: 'Live & 3-Hour Future Weather Radar - 16 Bit Weather',
    description: 'Live precipitation radar with 15-minute rain nowcast, 3-hour CONUS NOAA HRRR future radar, and severe weather overlays.',
    url: 'https://www.16bitweather.co/radar',
    siteName: '16 Bit Weather',
    images: [
      {
        url: '/api/og?title=Live+%26+Future+Radar&subtitle=15-Min+Nowcast+%2B+3h+HRRR+Projection',
        width: 1200,
        height: 630,
        alt: 'Live & Future Weather Radar - 16 Bit Weather',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Live & 3-Hour Future Weather Radar - 16 Bit Weather',
    description: 'Live precipitation radar with 15-minute rain nowcast, 3-hour CONUS HRRR future radar, and severe overlays.',
    images: ['/api/og?title=Live+%26+Future+Radar&subtitle=15-Min+Nowcast+%2B+3h+HRRR+Projection'],
  },
  alternates: {
    canonical: 'https://www.16bitweather.co/radar',
  },
}

export default function RadarLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      {/* JSON-LD must be a <script>; metadata.other renders a <meta> tag that crawlers ignore. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(radarJsonLd) }}
      />
      {/* Only the radar map pulls Carto basemap tiles and RainViewer composite frames. */}
      <link rel="preconnect" href="https://a.basemaps.cartocdn.com" />
      <link rel="preconnect" href="https://b.basemaps.cartocdn.com" />
      <link rel="dns-prefetch" href="https://c.basemaps.cartocdn.com" />
      <link rel="dns-prefetch" href="https://d.basemaps.cartocdn.com" />
      <link rel="preconnect" href="https://tilecache.rainviewer.com" />
      {children}
    </>
  )
}
