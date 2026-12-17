/**
 * 16-Bit Weather Platform - Homepage
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Server Component wrapper for SEO optimization
 * Keep the search and city guides in the initial HTML.
 */

import type { Metadata } from 'next'
import HomeClient from './home-client'
import { safeJsonLd } from '@/lib/utils'
import FeaturedCityLinks from '@/components/featured-city-links'
import HomeSeoContent from '@/components/home/home-seo-content'
import {
  HOMEPAGE_DESCRIPTION,
  HOMEPAGE_OG_IMAGE,
  HOMEPAGE_OG_TITLE,
  HOMEPAGE_TITLE,
} from '@/lib/seo/homepage'
import type { ReactElement } from 'react'

export const metadata: Metadata = {
  title: HOMEPAGE_TITLE,
  description: HOMEPAGE_DESCRIPTION,
  keywords: 'live weather, weather radar, space weather, kp index, solar flares, nws warnings, city climate, weather glossary, 16 bit weather',
  openGraph: {
    title: HOMEPAGE_OG_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    url: 'https://www.16bitweather.co',
    siteName: '16 Bit Weather',
    images: [
      {
        url: HOMEPAGE_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: '16 Bit Weather — live forecasts, radar, and space weather',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: HOMEPAGE_OG_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    images: [HOMEPAGE_OG_IMAGE],
    creator: '@16bitweather',
  },
  alternates: {
    canonical: 'https://www.16bitweather.co',
  },
}

const SITE_URL = 'https://www.16bitweather.co'

// JSON-LD structured data for the homepage (Organization + WebSite + WebApplication)
const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: '16 Bit Weather',
      url: SITE_URL,
      // Absolute raster logo: Google's Organization logo guidance rejects SVG.
      logo: `${SITE_URL}/icon-512.png`,
      // Profiles that already link back to the site (see app/about/page.tsx).
      sameAs: ['https://github.com/jelrod27', 'https://x.com/Justin_Elrod'],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: '16 Bit Weather',
      description: HOMEPAGE_DESCRIPTION,
      publisher: { '@id': `${SITE_URL}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: `${SITE_URL}/weather/{search_term_string}`,
        },
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#webapp`,
      name: '16 Bit Weather',
      description: HOMEPAGE_DESCRIPTION,
      url: SITE_URL,
      applicationCategory: 'WeatherApplication',
      operatingSystem: 'Web',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      author: { '@id': `${SITE_URL}/#organization` },
      featureList: [
        'Real-time weather data',
        '7-day weather forecast',
        'North America weather radar',
        'Air quality index',
        'Pollen count',
        'UV index',
        'Hourly forecast',
        'Space weather monitor',
        'City weather search',
      ],
    },
  ],
}

export default function HomePage(): ReactElement {
  return (
    <>
      {/* JSON-LD structured data - safe as jsonLd is a static constant */}
      <h1 className="sr-only">Live weather, radar, and space weather from 16 Bit Weather</h1>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <HomeClient>
        <HomeSeoContent />
        <FeaturedCityLinks title="Weather by city" />
      </HomeClient>
    </>
  )
}
