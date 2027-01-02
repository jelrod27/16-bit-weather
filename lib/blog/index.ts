import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'

import { publicationErrors } from '@/lib/newsletter/publication'
import { BLOG_CATEGORIES, getPostCategoryIds, type BlogCategory } from './categories'
import { extractKeyTermsFromGlossary } from './key-terms'

// Re-export the category layer so server code can import everything from
// `@/lib/blog`. Client components should import from `@/lib/blog/categories`
// directly to avoid pulling this fs-backed module into the browser bundle.
export { BLOG_CATEGORIES, getPostCategoryIds } from './categories'
export type { BlogCategory } from './categories'

const BLOG_DIR = path.join(process.cwd(), 'content/blog')

export type NewsletterCadence = 'wednesday_topic' | 'sunday_rearview'

export interface KeyTerm {
  term: string
  definition: string
  href?: string
}

export interface BlogPost {
  slug: string
  title: string
  date: string
  /**
   * Last substantive edit, when the post has been revised. Feeds `dateModified`
   * in the Article JSON-LD; posts without it report `date` for both.
   */
  updated?: string
  author: string
  summary: string
  tags: string[]
  heroImage: string
  readTime: number
  content: string
  // Newsletter metadata. All optional — older posts predate these fields.
  // See planning/prds/PRD-newsletter-redesign.md §4.1 for semantics.
  cadence?: NewsletterCadence
  coverageStatus?: 'complete' | 'partial'
  topic_slug?: string
  theme?: string
  opener_hash?: string
  key_phrases?: string[]
  images_used?: string[]
  keyTerms?: KeyTerm[]
  correction?: { text: string; source: string; url: string }
}

// Editorial display copy for verified historical posts. The archived newsletter
// and its publication record stay intact, including the original article body.
const archiveEdits = new Map<string, Pick<BlogPost, 'title' | 'summary' | 'updated' | 'correction'>>([
  ['severe-storms-on-may-3-1999-a-supercell-thunderstorm-near-bridge-creek', {
    title: '1999 Bridge Creek Tornado Wind Speed and How It Was Measured',
    summary: 'On May 3, 1999, mobile Doppler radar measured winds of 302 mph near Bridge Creek, Oklahoma. How did researchers calculate that speed?',
    updated: '2027-01-01',
    correction: {
      text: 'The opening paragraph incorrectly describes a surface measurement. Mobile radar sampled winds 32 meters (105 feet) above ground. After accounting for the tornado’s motion, researchers calculated a peak speed of 135 meters per second, or about 302 mph.',
      source: 'Wurman et al. (2007)',
      url: 'https://doi.org/10.1175/BAMS-88-1-31',
    },
  }],
])

const BLOG_CACHE_TTL_MS = 5 * 60_000

let cachedPosts: { posts: BlogPost[]; expiresAt: number } | null = null

export function getAllPosts(): BlogPost[] {
  if (process.env.NODE_ENV === 'production' && cachedPosts && Date.now() < cachedPosts.expiresAt) {
    return cachedPosts.posts
  }
  if (!fs.existsSync(BLOG_DIR)) return []
  
  const files = fs.readdirSync(BLOG_DIR).filter(f => f.endsWith('.md') || f.endsWith('.mdx'))
  
  const posts = files.map(filename => {
    const filePath = path.join(BLOG_DIR, filename)
    const fileContents = fs.readFileSync(filePath, 'utf8')
    if (publicationErrors(fileContents, filename).length) return null
    const { data, content } = matter(fileContents)
    
    // gray-matter (js-yaml) auto-coerces YAML timestamp scalars to Date
    // objects. Next's metadata serializer renders that as "[object Object]"
    // for `article:published_time`, which X's card validator rejects —
    // breaking the share preview image. Force a string here.
    const rawDate = data.date;
    const dateString =
      rawDate instanceof Date
        ? rawDate.toISOString()
        : typeof rawDate === 'string' && rawDate
          ? rawDate
          : new Date().toISOString();

    // Same YAML-timestamp coercion as `date`; absent on posts never revised.
    const rawUpdated = data.updated;
    const updatedString =
      rawUpdated instanceof Date
        ? rawUpdated.toISOString()
        : typeof rawUpdated === 'string' && rawUpdated
          ? rawUpdated
          : undefined;

    return {
      slug: data.slug || filename.replace(/\.mdx?$/, ''),
      title: data.title || 'Untitled',
      date: dateString,
      updated: updatedString,
      author: data.author || '16bitbot',
      summary: data.summary || '',
      tags: data.tags || [],
      heroImage: data.heroImage || '',
      readTime: data.readTime || Math.ceil(content.split(/\s+/).length / 200),
      content,
      ...(data.publication_version ? undefined : archiveEdits.get(data.slug)),
      cadence: data.cadence,
      coverageStatus: data.coverage_status === 'partial' ? 'partial' : data.coverage_status === 'complete' ? 'complete' : undefined,
      topic_slug: data.topic_slug,
      theme: data.theme,
      opener_hash: data.opener_hash,
      key_phrases: data.key_phrases,
      images_used: data.images_used,
      keyTerms: Array.isArray(data.keyTerms)
        ? data.keyTerms
        : extractKeyTermsFromGlossary(content, Array.isArray(data.tags) ? data.tags : [], 4),
    } as BlogPost
  })
  
  const sorted = posts.filter((post): post is BlogPost => post !== null).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  if (process.env.NODE_ENV === 'production') {
    cachedPosts = { posts: sorted, expiresAt: Date.now() + BLOG_CACHE_TTL_MS }
  }
  return sorted
}

export function getPostBySlug(slug: string): BlogPost | null {
  const posts = getAllPosts()
  return posts.find(p => p.slug === slug) || null
}

/** Categories that have at least one published post, in canonical order. */
/** Accepts an already-loaded post list so a caller need not re-read the disk. */
export function getCategoriesInUse(posts: BlogPost[] = getAllPosts()): BlogCategory[] {
  const used = new Set(posts.flatMap(p => getPostCategoryIds(p.tags)))
  return BLOG_CATEGORIES.filter(c => used.has(c.id))
}

export function getRelatedPosts(currentSlug: string, limit = 3): BlogPost[] {
  const posts = getAllPosts()
  const current = posts.find(p => p.slug === currentSlug)
  if (!current) return []
  
  const others = posts.filter(p => p.slug !== currentSlug)
  
  const scored = others.map(post => ({
    post,
    score: post.tags.filter(t => current.tags.some(ct => ct.toLowerCase() === t.toLowerCase())).length,
  }))
  
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map(s => s.post)
}
