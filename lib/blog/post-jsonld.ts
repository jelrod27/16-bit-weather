/**
 * Structured data and social-banner helpers for /blog and /blog/[slug].
 *
 * Pure module — no `fs`/Node imports — safe for server and client components
 * (same constraint as ./categories and ./hero).
 */

import { ogTypeForTags } from './hero'

const BASE_URL = 'https://www.16bitweather.co'

const PUBLISHER = {
  '@type': 'Organization',
  name: '16 Bit Weather',
  url: BASE_URL,
  logo: {
    '@type': 'ImageObject',
    url: `${BASE_URL}/icon-512.png`,
    width: 512,
    height: 512,
  },
} as const

/** The fields the SEO layer needs; a `BlogPost` satisfies it structurally. */
export interface BlogPostSeoInput {
  slug: string
  title: string
  date: string
  updated?: string
  author: string
  summary: string
  tags: string[]
  heroImage: string
  cadence?: 'wednesday_topic' | 'sunday_rearview'
}

/** Canonical URL of a post. */
export function blogPostUrl(slug: string): string {
  return `${BASE_URL}/blog/${slug}`
}

/**
 * Path of the generated social banner for a post, color-coded by topic tags
 * and labeled with its Wednesday/Sunday dispatch subtitle.
 */
export function blogPostOgImagePath(
  post: Pick<BlogPostSeoInput, 'title'> & { tags?: string[]; cadence?: 'wednesday_topic' | 'sunday_rearview' },
): string {
  const type = ogTypeForTags(post.tags ?? [])
  const subtitle =
    post.cadence === 'wednesday_topic'
      ? '16bitbot Wednesday Deep Dive'
      : '16bitbot Weekly Dispatch'
  return `/api/og/blog?title=${encodeURIComponent(post.title)}&subtitle=${encodeURIComponent(subtitle)}&type=${type}`
}

/**
 * Absolute image for structured data & RSS: the frontmatter hero when it is
 * already an absolute http(s) URL, otherwise the generated banner.
 */
export function blogPostImageUrl(
  post: Pick<BlogPostSeoInput, 'title' | 'heroImage'> & {
    tags?: string[]
    cadence?: 'wednesday_topic' | 'sunday_rearview'
  },
): string {
  if (/^https?:\/\//i.test(post.heroImage)) return post.heroImage
  return `${BASE_URL}${blogPostOgImagePath(post)}`
}

/**
 * An Article and its BreadcrumbList in one `@graph`, matching the pattern in
 * `lib/education/guide-seo.ts`. `dateModified` falls back to `datePublished`
 * for the posts that have never been revised.
 */
export function buildBlogPostJsonLd(post: BlogPostSeoInput): Record<string, unknown> {
  const url = blogPostUrl(post.slug)

  const article = {
    '@type': 'Article',
    headline: post.title,
    description: post.summary,
    datePublished: post.date,
    dateModified: post.updated || post.date,
    author: { '@type': 'Person', name: post.author },
    publisher: PUBLISHER,
    image: blogPostImageUrl(post),
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    keywords: post.tags.join(', '),
    articleSection: 'Weather',
  }

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: BASE_URL },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${BASE_URL}/blog` },
      { '@type': 'ListItem', position: 3, name: post.title, item: url },
    ],
  }

  return { '@context': 'https://schema.org', '@graph': [article, breadcrumb] }
}

/** Structured data for the /blog archive page (`Blog` + `BreadcrumbList`). */
export function buildBlogIndexJsonLd(
  posts: Array<Pick<BlogPostSeoInput, 'slug' | 'title' | 'date' | 'author'>>,
): Record<string, unknown> {
  const blogUrl = `${BASE_URL}/blog`

  const blog = {
    '@type': 'Blog',
    name: '16 Bit Weather Blog',
    description:
      'Twice-weekly weather intelligence from 16bitbot: Sunday severe-weather rearviews and Wednesday meteorology deep-dives.',
    url: blogUrl,
    publisher: PUBLISHER,
    blogPost: posts.slice(0, 10).map(post => ({
      '@type': 'BlogPosting',
      headline: post.title,
      url: blogPostUrl(post.slug),
      datePublished: post.date,
      author: { '@type': 'Person', name: post.author },
    })),
  }

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: BASE_URL },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: blogUrl },
    ],
  }

  return { '@context': 'https://schema.org', '@graph': [blog, breadcrumb] }
}
