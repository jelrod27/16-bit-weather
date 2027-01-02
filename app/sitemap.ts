import type { MetadataRoute } from 'next'
import deepSkyCatalog from '@/data/deep-sky-catalog.json'
import { cityData as cityMetadata, getCityEnrichment } from '@/lib/cities'
import { getAllPosts } from '@/lib/blog'
import { SPACE_WEATHER_INTENTS, intentHref } from '@/lib/space-weather/intents'
import { getGuideLastModified } from '@/lib/education/content'
import {
  FEATURED_DETAIL_SLUGS,
  getAllWeatherSystemSlugs,
  getEducationDetailHref,
  type EducationEntryKind,
} from '@/lib/education/entries'
import { GUIDE_REVISIONS, startOfUtcHour } from '@/lib/seo/sitemap-lastmod'
import type { DeepSkyObject } from '@/lib/stargazer/types'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://www.16bitweather.co'
  const hourly = startOfUtcHour()

  try {
    let blogPosts: MetadataRoute.Sitemap = []
    try {
      blogPosts = getAllPosts().map(post => ({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.updated || post.date),
        changeFrequency: 'monthly' as const,
        priority: 0.7,
      }))
    } catch {
      console.error('[sitemap] Failed to load blog posts')
    }

    const latestPostDate = blogPosts[0]?.lastModified

    const staticPages: MetadataRoute.Sitemap = [
      { url: baseUrl, changeFrequency: 'weekly', priority: 1 },
      { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.6 },

      { url: `${baseUrl}/radar`, changeFrequency: 'monthly', priority: 0.9 },
      { url: `${baseUrl}/severe`, changeFrequency: 'monthly', priority: 0.9 },
      { url: `${baseUrl}/warnings`, changeFrequency: 'monthly', priority: 0.95 },
      { url: `${baseUrl}/alerts`, changeFrequency: 'monthly', priority: 0.9 },
      { url: `${baseUrl}/space-weather`, lastModified: hourly, changeFrequency: 'hourly', priority: 0.9 },
      { url: `${baseUrl}/read-your-sky`, lastModified: GUIDE_REVISIONS.readYourSky, changeFrequency: 'monthly', priority: 0.75 },
      { url: `${baseUrl}/stargazer`, changeFrequency: 'monthly', priority: 0.85 },
      { url: `${baseUrl}/stargazer/objects`, changeFrequency: 'monthly', priority: 0.6 },
      { url: `${baseUrl}/tropical`, changeFrequency: 'daily', priority: 0.8 },
      { url: `${baseUrl}/aviation`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/travel`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/travel/turbulence`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/winter`, changeFrequency: 'monthly', priority: 0.7 },
      { url: `${baseUrl}/earth-sciences`, changeFrequency: 'monthly', priority: 0.8 },

      { url: `${baseUrl}/blog`, lastModified: latestPostDate, changeFrequency: 'weekly', priority: 0.9 },
      { url: `${baseUrl}/news`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/education`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/education/weather-skills`, changeFrequency: 'monthly', priority: 0.75 },
      { url: `${baseUrl}/cloud-types`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/weather-systems`, changeFrequency: 'monthly', priority: 0.8 },
      { url: `${baseUrl}/fun-facts`, changeFrequency: 'monthly', priority: 0.7 },
      { url: `${baseUrl}/education/glossary`, changeFrequency: 'monthly', priority: 0.7 },
    ]

    const educationDetailPage = (kind: EducationEntryKind, slug: string) => ({
      url: `${baseUrl}${getEducationDetailHref(kind, slug)}`,
      lastModified: getGuideLastModified(kind, slug) ?? undefined,
      changeFrequency: 'monthly' as const,
      priority: 0.75,
    })

    const educationDetailPages: MetadataRoute.Sitemap = [
      ...getAllWeatherSystemSlugs().map((slug) => educationDetailPage('weather-system', slug)),
      ...FEATURED_DETAIL_SLUGS.cloud.map((slug) => educationDetailPage('cloud', slug)),
      ...FEATURED_DETAIL_SLUGS.phenomenon.map((slug) => educationDetailPage('phenomenon', slug)),
    ]

    // The space weather hub and intent pages render live SWPC readings hourly.
    for (const intent of SPACE_WEATHER_INTENTS) {
      staticPages.push({
        url: `${baseUrl}${intentHref(intent.slug)}`,
        lastModified: hourly,
        changeFrequency: 'hourly',
        priority: 0.8,
      })
    }

    // The directory hub: the only indexable page that links every city.
    staticPages.push({
      url: `${baseUrl}/weather`,
      lastModified: GUIDE_REVISIONS.cityClimate,
      changeFrequency: 'monthly',
      priority: 0.8,
    })

    // Climate copy is static; only the client-fetched forecast changes.
    const cityPages: MetadataRoute.Sitemap = [...Object.keys(cityMetadata || {}), 'london'].map(citySlug => ({
      url: `${baseUrl}/weather/${citySlug}`,
      lastModified: getCityEnrichment(citySlug)?.revised ?? GUIDE_REVISIONS.cityClimate,
      changeFrequency: 'monthly' as const,
      priority: 0.9,
    }))

    const deepSkyPages: MetadataRoute.Sitemap = (deepSkyCatalog as DeepSkyObject[]).map(obj => ({
      url: `${baseUrl}/stargazer/objects/${obj.id}`,
      lastModified: GUIDE_REVISIONS.deepSky,
      changeFrequency: 'monthly' as const,
      priority: 0.4,
    }))

    return [...staticPages, ...educationDetailPages, ...cityPages, ...blogPosts, ...deepSkyPages]
  } catch (error) {
    console.error('Error generating sitemap:', error)
    return [
      { url: baseUrl, changeFrequency: 'weekly' as const, priority: 1 },
      { url: `${baseUrl}/about`, changeFrequency: 'monthly' as const, priority: 0.8 },
    ]
  }
}
