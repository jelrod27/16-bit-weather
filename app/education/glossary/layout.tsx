/**
 * Weather Glossary Layout — SEO for /education/glossary
 */

import type { Metadata } from 'next'
import FeaturedCityLinks from '@/components/featured-city-links'
import { safeJsonLd } from '@/lib/utils'
import { getAllConcepts } from '@/lib/weather-concepts'
import { getAllMetrics } from '@/lib/weather-definitions'

const GLOSSARY_URL = 'https://www.16bitweather.co/education/glossary'

export const metadata: Metadata = {
  // The root layout's title template appends the brand.
  title: 'English Weather Glossary: Forecast Terms',
  description:
    'Plain-English glossary of UV Index, humidity, pressure, dew point, CAPE, supercells, mesocyclones, and wind shear.',
  keywords:
    'english weather glossary, weather terms explained, UV index explained, humidity definition, barometric pressure meaning, CAPE, supercell, mesocyclone, wind shear, dew point, meteorology glossary',
  openGraph: {
    title: 'English Weather Glossary — Forecast & Storm Terms Explained',
    description:
      'Plain-English definitions of UV Index, humidity, pressure, dew point, CAPE, supercells, and storm spotter concepts. Not a live city forecast.',
    url: GLOSSARY_URL,
    siteName: '16 Bit Weather',
    images: [
      {
        url: '/api/og?title=Weather+Glossary&subtitle=UV%2C+Humidity%2C+CAPE+%26+More',
        width: 1200,
        height: 630,
        alt: 'Weather Glossary - 16 Bit Weather',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'English Weather Glossary — Forecast & Storm Terms',
    description: 'Plain-English definitions of forecast metrics and severe weather concepts.',
    images: ['/api/og?title=Weather+Glossary&subtitle=UV%2C+Humidity%2C+CAPE+%26+More'],
  },
  alternates: {
    canonical: GLOSSARY_URL,
    languages: {
      en: GLOSSARY_URL,
      'x-default': GLOSSARY_URL,
    },
  },
}

const definedTerms = [...getAllMetrics(), ...getAllConcepts()].map((entry) => ({
  '@type': 'DefinedTerm',
  name: entry.name,
  description: entry.brief,
  url: `${GLOSSARY_URL}#${entry.id}`,
}))

const glossarySchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Education',
          item: 'https://www.16bitweather.co/education',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Weather Glossary',
          item: GLOSSARY_URL,
        },
      ],
    },
    {
      '@type': 'DefinedTermSet',
      name: 'Weather Metric & Storm Concept Glossary',
      description: 'Comprehensive definitions of forecast measurements and meteorology concepts',
      url: GLOSSARY_URL,
      hasDefinedTerm: definedTerms,
    },
    {
      '@type': 'WebPage',
      name: 'English Weather Glossary: Forecast Metrics & Storm Concepts',
      url: GLOSSARY_URL,
      inLanguage: 'en',
      description:
        'Plain-English definitions of forecast metrics and spotter concepts — not a live city weather page',
      isPartOf: { '@id': 'https://www.16bitweather.co/#website' },
      about: { '@type': 'DefinedTermSet', url: GLOSSARY_URL },
    },
  ],
}

export default function EducationGlossaryLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(glossarySchema) }}
      />
      {children}
      <FeaturedCityLinks
        title="See metrics in context — city forecasts"
        limit={8}
      />
    </>
  )
}
