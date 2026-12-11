/**
 * The `/blog` index URL surface: tag slugs, filter/pagination parsing, and the
 * hrefs that link them together.
 *
 * Pure module — no `fs`/Node imports — safe for server and client components
 * (same constraint as ./categories and ./hero).
 */

import { BLOG_CATEGORIES, getPostCategoryIds, type BlogCategoryId } from './categories'

/** Cards per page on `/blog`. Page 1 spends one of these on the featured hero. */
export const POSTS_PER_PAGE = 10

export type BlogCadenceFilter = 'sunday' | 'wednesday'

const MAX_QUERY_LENGTH = 120

/**
 * URL form of a raw frontmatter tag. `Severe Weather`, `severe weather` and
 * `severe-weather` all collapse to `severe-weather`, so a tag has exactly one
 * URL no matter how the frontmatter spelled it.
 */
export function tagSlug(tag: string): string {
  return tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Raw `searchParams` for /blog, as Next hands them to the route. */
export interface BlogIndexSearchParams {
  category?: string | string[]
  tag?: string | string[]
  cadence?: string | string[]
  q?: string | string[]
  page?: string | string[]
}

export interface BlogIndexQuery {
  /** A `BLOG_CATEGORIES` id, or null when absent/unrecognised. */
  category: BlogCategoryId | null
  /** A tag slug, or null when absent/empty. */
  tag: string | null
  /** Editorial cadence (`sunday` | `wednesday`), or null when unfiltered. */
  cadence: BlogCadenceFilter | null
  /** Search query text, or null when absent/empty. */
  q: string | null
  /** 1-based page number, or null when the parameter was not a valid page. */
  page: number | null
}

/** Known legacy Sunday dispatches that predate frontmatter `cadence` and `weekly-*` tags. */
const LEGACY_SUNDAY_DISPATCH_SLUGS: ReadonlySet<string> = new Set([
  '2026-03-29-spring-storms-solar-flares-late-freeze',
  '2026-04-05-shaking-earth-quiet-sun-pacific-tremors',
  '2026-04-12-super-el-nino-severe-weather-week',
  '2026-04-19-this-week-in-weather-lyrids-severe-pattern-earth-day',
])

/** Infer editorial cadence (`sunday` dispatch vs `wednesday` deep-dive) from frontmatter/tags/legacy slug. */
export function getPostCadence(post: {
  slug?: string
  cadence?: string
  tags: string[]
}): BlogCadenceFilter {
  if (post.cadence === 'sunday_rearview') return 'sunday'
  if (post.cadence === 'wednesday_topic') return 'wednesday'
  const slugs = post.tags.map(tagSlug)
  if (slugs.includes('weekly-recap') || slugs.includes('weekly-dispatch')) return 'sunday'
  if (
    post.slug &&
    (LEGACY_SUNDAY_DISPATCH_SLUGS.has(post.slug) || post.slug.startsWith('this-week-in-weather'))
  ) {
    return 'sunday'
  }
  return 'wednesday'
}

/**
 * Reads the index query out of raw `searchParams`. An unrecognised category or
 * tag narrows to nothing rather than 404ing (those URLs are already indexed as
 * canonical duplicates), but a malformed `page` returns null so the route can
 * `notFound()` instead of silently serving page 1 under a different URL.
 */
export function parseBlogIndexQuery(params: BlogIndexSearchParams): BlogIndexQuery {
  const first = (value: string | string[] | undefined): string | undefined =>
    Array.isArray(value) ? value[0] : value

  const categoryParam = first(params.category)
  const category = BLOG_CATEGORIES.find(c => c.id === categoryParam)?.id ?? null

  const tagParam = first(params.tag)
  const tag = tagParam ? tagSlug(tagParam) || null : null

  const cadenceParam = first(params.cadence)?.trim().toLowerCase()
  const cadence: BlogCadenceFilter | null =
    cadenceParam === 'sunday' || cadenceParam === 'wednesday' ? cadenceParam : null

  const qParam = first(params.q)?.trim().slice(0, MAX_QUERY_LENGTH)
  const q = qParam ? qParam : null

  const pageParam = first(params.page)
  let page: number | null = 1
  if (pageParam !== undefined) {
    page = /^\d+$/.test(pageParam) && Number(pageParam) >= 1 ? Number(pageParam) : null
  }

  return { category, tag, cadence, q, page }
}

/** A post as far as index filtering is concerned. */
interface FilterablePost {
  slug?: string
  tags: string[]
  cadence?: string
  title?: string
  summary?: string
}

/** Posts matching active filters, in the order they were given. */
export function filterBlogPosts<T extends FilterablePost>(
  posts: T[],
  {
    category,
    tag,
    cadence = null,
    q = null,
  }: {
    category: BlogCategoryId | null
    tag: string | null
    cadence?: BlogCadenceFilter | null
    q?: string | null
  },
): T[] {
  const needle = q?.trim().toLowerCase() ?? ''
  return posts.filter(post => {
    if (category && !getPostCategoryIds(post.tags).includes(category)) return false
    if (tag && !post.tags.some(t => tagSlug(t) === tag)) return false
    if (cadence && getPostCadence(post) !== cadence) return false
    if (
      needle &&
      ![post.title, post.summary, ...post.tags].some(value =>
        value?.toLowerCase().includes(needle),
      )
    ) {
      return false
    }
    return true
  })
}

/** Page count for a filtered list. An empty list still has one (empty) page. */
export function blogTotalPages(postCount: number): number {
  return Math.max(1, Math.ceil(postCount / POSTS_PER_PAGE))
}

/** The slice of `posts` shown on `page` (1-based). */
export function blogPageSlice<T>(posts: T[], page: number): T[] {
  return posts.slice((page - 1) * POSTS_PER_PAGE, page * POSTS_PER_PAGE)
}

/**
 * Canonical href for an index view. Page 1 is `/blog`, never `/blog?page=1`,
 * so the first page has one URL and one canonical.
 */
export function blogIndexHref({
  category = null,
  tag = null,
  cadence = null,
  q = null,
  page = 1,
}: {
  category?: BlogCategoryId | string | null
  tag?: string | null
  cadence?: BlogCadenceFilter | null
  q?: string | null
  page?: number
} = {}): string {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (cadence) params.set('cadence', cadence)
  if (tag) params.set('tag', tag)
  const trimmedQ = q?.trim().slice(0, MAX_QUERY_LENGTH)
  if (trimmedQ) params.set('q', trimmedQ)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `/blog?${query}` : '/blog'
}

/**
 * Path to a post. Slugs come from filenames under `content/blog`, so they are
 * already constrained, but validating here gives the URL one definition and
 * means a malformed filename degrades to the index instead of emitting a
 * broken link.
 */
export function blogPostHref(slug: string): string {
  return /^[a-z0-9][a-z0-9-]*$/.test(slug) ? `/blog/${slug}` : '/blog'
}
