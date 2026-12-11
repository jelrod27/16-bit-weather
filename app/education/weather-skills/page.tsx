import WeatherSkills from '@/components/education/weather-skills'
import { safeJsonLd } from '@/lib/utils'
import { getWeatherReturnHref } from '@/lib/weather/journey'
import type { Metadata } from 'next'
import type { ReactElement } from 'react'

const SKILLS_URL = 'https://www.16bitweather.co/education/weather-skills'
const OG_IMAGE = '/api/og?title=Weather+Skills&subtitle=Clouds%2C+Storms+%26+Radar'

export const metadata: Metadata = {
  title: 'Weather Skills: Clouds, Storms and Radar',
  description: 'Three short illustrated lessons to help you recognize clouds, understand storms, and read radar alongside your forecast.',
  openGraph: {
    title: 'Weather Skills: Clouds, Storms & Radar',
    description: 'Three short illustrated lessons to help you recognize clouds, understand storms, and read radar alongside your forecast.',
    url: SKILLS_URL,
    siteName: '16 Bit Weather',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Weather Skills - 16 Bit Weather',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Weather Skills: Clouds, Storms & Radar',
    description: 'Three short illustrated lessons on clouds, storms, and radar.',
    images: [OG_IMAGE],
  },
  alternates: { canonical: SKILLS_URL },
}

const weatherSkillsJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'LearningResource',
      name: 'Weather Skills: Clouds, Storms and Radar',
      description: 'Three short illustrated lessons covering cloud identification, storm structure, and reading weather radar.',
      url: SKILLS_URL,
      educationalLevel: 'Beginner to Intermediate',
      learningResourceType: 'Interactive Lesson',
      inLanguage: 'en',
      isPartOf: { '@id': 'https://www.16bitweather.co/#website' },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Education', item: 'https://www.16bitweather.co/education' },
        { '@type': 'ListItem', position: 2, name: 'Weather Skills', item: SKILLS_URL },
      ],
    },
  ],
}

interface WeatherSkillsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function WeatherSkillsPage({ searchParams }: WeatherSkillsPageProps): Promise<ReactElement> {
  const query = await searchParams
  const lesson = query.lesson === 'storms' || query.lesson === 'radar' ? query.lesson : 'clouds'
  const returnHref = getWeatherReturnHref(typeof query.returnTo === 'string' ? query.returnTo : null)

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(weatherSkillsJsonLd) }}
      />
      <WeatherSkills key={lesson} initialLesson={lesson} returnHref={returnHref} />
    </>
  )
}
