/** @jest-environment node */

import { GET } from '@/app/blog/rss.xml/route'
import { escapeCdata } from '@/lib/blog/rss'
import { extractKeyTermsFromGlossary } from '@/lib/blog/key-terms'
import { buildBlogIndexJsonLd } from '@/lib/blog/post-jsonld'
import { getAllPosts, getPostCategoryIds } from '@/lib/blog'

describe('blog RSS escaping & enclosures', () => {
  it('escapes ]]> inside CDATA without closing the section prematurely', () => {
    expect(escapeCdata('Unsafe ]]> title')).toBe('Unsafe ]]]]><![CDATA[> title')
  })

  it('renders valid RSS XML with image enclosures for all posts', async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    const xml = await response.text()
    expect(xml).toContain('<rss version="2.0"')
    expect(xml).toContain('<enclosure url="')
  })
})

describe('extractKeyTermsFromGlossary', () => {
  it('matches meteorology concepts & metrics and links them to glossary anchors', () => {
    const terms = extractKeyTermsFromGlossary(
      'Strong CAPE and 45 kt of wind shear sustained a classic supercell with high dew points.',
      ['severe weather'],
      4,
    )

    expect(terms.map(t => t.term)).toEqual(['Supercell', 'CAPE', 'Wind Shear', 'Dew Point'])
    expect(terms.map(t => t.href)).toEqual([
      '/education/glossary#supercell',
      '/education/glossary#cape',
      '/education/glossary#wind-shear',
      '/education/glossary#dew-point',
    ])
  })

  it('returns empty array when no curated terms match', () => {
    expect(extractKeyTermsFromGlossary('A quiet mild morning with clear skies.', [])).toEqual([])
  })
})

describe('blog tags mapping & index schema', () => {
  it('maps previously unmapped editorial tags such as severe storms', () => {
    expect(getPostCategoryIds(['severe storms'])).toEqual(['severe-weather'])
    expect(getPostCategoryIds(['biometeorology', 'marine'])).toEqual(['climate-earth'])
  })

  it('builds valid Blog + BreadcrumbList JSON-LD', () => {
    const posts = getAllPosts().slice(0, 3)
    const jsonLd = buildBlogIndexJsonLd(posts)
    const graph = jsonLd['@graph'] as Array<Record<string, unknown>>
    const blogNode = graph.find(n => n['@type'] === 'Blog')
    expect(blogNode).toBeDefined()
    expect((blogNode!.blogPost as unknown[]).length).toBe(posts.length)
  })
})
