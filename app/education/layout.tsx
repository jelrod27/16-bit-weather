import type { Metadata } from 'next'
import { safeJsonLd } from '@/lib/utils'

const BASE_URL = 'https://www.16bitweather.co'
const EDUCATION_URL = `${BASE_URL}/education`

export const metadata: Metadata = {
  // The root layout's title template appends the brand.
  title: 'Weather Education Hub: Learn Meteorology',
  description: 'Learn meteorology with interactive lessons on weather systems, cloud types, weather phenomena, and extreme weather. Free educational resources.',
  keywords: 'weather education, learn meteorology, cloud types, weather systems, weather phenomena, weather science',
  openGraph: {
    title: 'Weather Education Hub',
    description: 'Interactive meteorology lessons and weather science resources.',
    url: EDUCATION_URL,
    siteName: '16 Bit Weather',
    images: [
      {
        url: '/api/og?title=Weather+Education+Hub&subtitle=Learn+Meteorology',
        width: 1200,
        height: 630,
        alt: 'Weather Education Hub',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Weather Education Hub',
    description: 'Interactive meteorology lessons and weather science resources.',
    images: ['/api/og?title=Weather+Education+Hub&subtitle=Learn+Meteorology'],
  },
  alternates: {
    canonical: EDUCATION_URL,
  },
}

const educationJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      name: 'Weather Education Hub',
      description: 'Encyclopedias, weather glossary, interactive lessons, and shareable meteorology guides.',
      url: EDUCATION_URL,
      isPartOf: { '@type': 'WebSite', name: '16 Bit Weather', url: BASE_URL },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: BASE_URL },
        { '@type': 'ListItem', position: 2, name: 'Education', item: EDUCATION_URL },
      ],
    },
  ],
}

export default function EducationLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(educationJsonLd) }}
      />
      {children}
    </>
  )
}
