/**
 * City Weather Page - Server Component
 *
 * Live weather renders first. Curated climate guides open below it, including
 * monthly averages that readers can access without client-side weather data.
 */

import { Suspense } from 'react'
import type { Metadata } from 'next'

import { safeJsonLd } from '@/lib/utils'
import CityWeatherClient from './client'
import { HomeLink } from '@/components/home-link'
import CityClimateGuide from '@/components/city/city-climate-guide'
import { ResponsiveContainer } from '@/components/responsive-container'
import {
  CITY_DATA,
  cityData as cityMetadata,
  getCityEnrichment,
  getNearbyCities,
} from '@/lib/cities'
import { slugToDisplayName, slugToSearchTerm } from '@/lib/city-slug'
import { london, londonClimate } from '@/lib/seo/london'
import { featuredCityLocation } from '@/lib/geocoding/featured-cities'
import { buildCityPageMetadata } from '@/lib/seo/city-page-seo'

const BASE_URL = 'https://www.16bitweather.co'

export async function generateStaticParams(): Promise<Array<{ city: string }>> {
  return [...Object.keys(cityMetadata), 'london'].map(citySlug => ({ city: citySlug }))
}

export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const { city: citySlug } = await params
  const city = citySlug === 'london' ? london : cityMetadata[citySlug]

  if (!city) {
    const displayName = slugToDisplayName(citySlug)
    return {
      title: `${displayName} Weather Forecast`,
      description: `Live weather conditions and forecast for ${displayName}.`,
      robots: { index: false, follow: true },
      alternates: { canonical: `${BASE_URL}/weather/${citySlug}` },
    }
  }

  return buildCityPageMetadata(city, citySlug)
}

interface PageParams {
  params: Promise<{ city: string }>
}

export default async function CityWeatherPage({ params }: PageParams) {
  const { city: citySlug } = await params

  const city = citySlug === 'london' ? london : cityMetadata[citySlug]

  const cityInfo = city || {
    name: slugToDisplayName(citySlug),
    state: '',
    searchTerm: slugToSearchTerm(citySlug),
    title: `${slugToDisplayName(citySlug)} Weather Forecast - 16 Bit Weather`,
    description: `Current weather conditions and 7-day forecast for ${slugToDisplayName(citySlug)}.`,
    content: {
      intro: `Weather information for ${slugToDisplayName(citySlug)}.`,
      climate: 'Real-time weather data and forecasts available.',
      patterns: 'Check current conditions and extended forecasts.',
    },
  }

  const isPredefinedCity = !!city
  const enrichment = city === london ? londonClimate : isPredefinedCity ? getCityEnrichment(citySlug) : null
  const nearbyCities = isPredefinedCity ? getNearbyCities(citySlug) : []
  const fullLocation = cityInfo.state ? `${cityInfo.name}, ${cityInfo.state}` : cityInfo.name
  const international = featuredCityLocation(citySlug)
  const coordinates = international ?? (CITY_DATA as Record<string, { lat: number; lon: number } | undefined>)[citySlug]

  const webPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `${fullLocation} Climate & Year-Round Weather Guide`,
    description: `${fullLocation} climate averages, monthly weather patterns, and best time to visit.`,
    url: `${BASE_URL}/weather/${citySlug}`,
    about: {
      '@type': 'Place',
      name: fullLocation,
      address: {
        '@type': 'PostalAddress',
        addressLocality: cityInfo.name,
        addressRegion: cityInfo.state || undefined,
        addressCountry: international?.country ?? (city ? 'US' : undefined),
      },
      // schema.org has no WeatherForecast type; coordinates are what a Place can carry.
      ...(coordinates
        ? {
            geo: {
              '@type': 'GeoCoordinates',
              latitude: coordinates.lat,
              longitude: coordinates.lon,
            },
          }
        : {}),
    },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: BASE_URL },
        { '@type': 'ListItem', position: 2, name: 'City climate guides', item: `${BASE_URL}/weather` },
        { '@type': 'ListItem', position: 3, name: fullLocation, item: `${BASE_URL}/weather/${citySlug}` },
      ],
    },
  }

  const faqJsonLd = enrichment?.faqs?.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: enrichment.faqs.map(faq => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      }
    : null

  const climateGuide = isPredefinedCity ? (
    <CityClimateGuide
      fullLocation={fullLocation}
      cityName={cityInfo.name}
      content={cityInfo.content}
      enrichment={enrichment}
      nearbyCities={nearbyCities}
      country={international?.country}
      defaultOpen
    />
  ) : null

  const visitTip = enrichment?.visitPreview && enrichment.bestTimeToVisit ? (
    <p className="mb-3 text-sm leading-relaxed">
      <a href="#best-time-to-visit" className="font-semibold text-primary underline underline-offset-2">
        Best time to visit {cityInfo.name}
      </a>
      {' · '}{enrichment.visitPreview}
    </p>
  ) : null

  // Server-rendered so the page has its topic heading before the live card loads.
  const heading = (loading: boolean) => (
    <h1 style={loading ? { fontFamily: 'ui-monospace, monospace' } : undefined} className="mb-3 font-mono text-lg font-bold uppercase tracking-wider text-primary sm:text-xl">
      {isPredefinedCity ? `${fullLocation} Weather & Climate Guide` : `${fullLocation} hourly and 7-day weather forecast`}
    </h1>
  )

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(webPageJsonLd) }}
      />
      {faqJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }}
        />
      ) : null}

      <Suspense
        fallback={
          <div className="min-h-screen bg-background text-foreground">
            <ResponsiveContainer maxWidth="2xl" padding="md" className="pt-6">
              <div className="mb-7"><HomeLink /></div>
              {heading(true)}
              {visitTip}
              {/* Keep the guide below the initial viewport while the live
                  forecast hydrates, so already-painted reading is not pushed
                  down. The anchor keeps the static guide reachable. */}
              <div className="min-h-screen text-sm text-muted-foreground" style={{ fontFamily: 'system-ui, sans-serif' }}>
                <p>Loading live weather data...</p>
                {climateGuide ? (
                  <a href="#city-climate-guide" className="mt-3 inline-block underline underline-offset-2">
                    Read the climate guide for {fullLocation}
                  </a>
                ) : null}
              </div>
              <div className="mt-8">{climateGuide}</div>
            </ResponsiveContainer>
          </div>
        }
      >
        <CityWeatherClient
          city={cityInfo}
          catalogLocation={international ?? (city && coordinates ? {
            lat: coordinates.lat, lon: coordinates.lon, displayName: `${fullLocation}, US`, country: 'US',
          } : undefined)}
          citySlug={citySlug}
          heading={heading(false)}
          visitTip={visitTip}
          climateGuide={climateGuide}
        />
      </Suspense>
    </>
  )
}

export const revalidate = 600
