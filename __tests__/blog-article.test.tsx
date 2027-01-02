import React from 'react'
import { render, screen, within } from '@testing-library/react'
import type { BlogPost } from '@/lib/blog'

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ alt, fetchPriority }: { src: string; alt: string; fetchPriority?: string }) => (
    <div role="img" aria-label={alt} data-fetch-priority={fetchPriority} />
  ),
}))

jest.mock('@/components/page-wrapper', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

jest.mock('@/components/share-buttons', () => ({
  ShareButtons: () => <div data-testid="share-buttons" />,
}))

import { getPostBySlug } from '@/lib/blog'
import { BlogArticle } from '@/app/blog/[slug]/blog-article'
import { allowedBlogUrl, resolveArticleMarkdownLink } from '@/lib/blog/allowed-hosts'

const basePost: BlogPost = {
  slug: 'sunday-outlook',
  title: 'Sunday Outlook',
  date: '2026-10-11T12:00:00.000Z',
  author: '16bitbot',
  summary: 'A weekly weather outlook.',
  tags: ['Weather'],
  heroImage: '',
  readTime: 3,
  content: 'Article body.\n\n## Source coverage\n\nCoverage details.',
}

it('keeps the Bridge Creek archive available with a corrected headline and measurement height', () => {
  const post = getPostBySlug('severe-storms-on-may-3-1999-a-supercell-thunderstorm-near-bridge-creek')
  expect(post).not.toBeNull()
  render(<BlogArticle post={post!} relatedPosts={[]} />)
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1999 Bridge Creek Tornado Wind Speed')
  expect(post!.title.length).toBeLessThanOrEqual(60)
  expect(post!.summary).toContain('302 mph')
  const correction = screen.getByRole('complementary', { name: 'Editorial correction' })
  expect(correction).toHaveTextContent('32 meters')
  expect(within(correction).getByRole('link')).toHaveAttribute('href', 'https://doi.org/10.1175/BAMS-88-1-31')
})

describe('BlogArticle source coverage disclosure', () => {
  it('renders complete coverage in a disclosure', () => {
    const post = { ...basePost, coverageStatus: 'complete' as const }
    const { container } = render(<BlogArticle post={post} relatedPosts={[]} />)

    expect(screen.getByText('Article body.')).toBeInTheDocument()
    expect(screen.getByText('Source coverage and data limitations')).toBeInTheDocument()
    expect(container.querySelector('details')).toHaveTextContent('Coverage details.')
    expect(screen.queryByText(/Some source data was incomplete/)).not.toBeInTheDocument()
  })

  it('shows an incomplete coverage notice for partial coverage', () => {
    const post = { ...basePost, coverageStatus: 'partial' as const }
    render(<BlogArticle post={post} relatedPosts={[]} />)

    expect(screen.getByText(/Some source data was incomplete/)).toBeInTheDocument()
    expect(screen.getByText('Source coverage and data limitations')).toBeInTheDocument()
  })

  it('keeps legacy source coverage headings in the article body', () => {
    render(<BlogArticle post={basePost} relatedPosts={[]} />)

    expect(screen.getByText(/Article body\.\s+## Source coverage\s+Coverage details\./)).toBeInTheDocument()
    expect(screen.queryByText('Source coverage and data limitations')).not.toBeInTheDocument()
    expect(screen.queryByText(/Some source data was incomplete/)).not.toBeInTheDocument()
  })
})

describe('BlogArticle live weather cross-links and hero priority', () => {
  it('renders Track Live Weather cross-links to radar, warnings, news, alerts, and climate guides', () => {
    render(<BlogArticle post={{ ...basePost, coverageStatus: 'complete' }} relatedPosts={[]} />)

    const strip = screen.getByRole('heading', { name: 'Track Live Weather' }).closest('section')!
    expect(within(strip).getByRole('link', { name: /Live & 3h Future Radar/ })).toHaveAttribute('href', '/radar')
    expect(within(strip).getByRole('link', { name: /Active NWS Warnings/ })).toHaveAttribute('href', '/warnings')
    expect(within(strip).getByRole('link', { name: /City Climate Guides/ })).toHaveAttribute('href', '/weather')
    expect(within(strip).getByRole('link', { name: /Earth & Space News/ })).toHaveAttribute('href', '/news')
    expect(within(strip).getByRole('link', { name: /Bitwatch Alerts/ })).toHaveAttribute('href', '/alerts')
  })

  it('renders topic-matched links for space-weather dispatches', () => {
    render(
      <BlogArticle
        post={{ ...basePost, tags: ['aurora', 'solar flare'], coverageStatus: 'complete' }}
        relatedPosts={[]}
      />,
    )

    const strip = screen.getByRole('heading', { name: 'Track Live Weather' }).closest('section')!
    expect(within(strip).getByRole('link', { name: /Space Weather Monitor/ })).toHaveAttribute('href', '/space-weather')
    expect(within(strip).getByRole('link', { name: /Stargazer Sky Forecast/ })).toHaveAttribute('href', '/stargazer')
  })

  it('opens verified 16bitweather.co markdown links in-tab and keeps allowlisted hosts external', () => {
    expect(resolveArticleMarkdownLink('https://www.16bitweather.co/radar?lat=37#map')).toEqual({
      href: '/radar?lat=37#map',
      external: false,
    })
    expect(resolveArticleMarkdownLink('https://16bitweather.co/education/glossary')).toEqual({
      href: '/education/glossary',
      external: false,
    })
    expect(resolveArticleMarkdownLink('https://www.noaa.gov/')).toEqual({
      href: 'https://www.noaa.gov/',
      external: true,
    })
    expect(resolveArticleMarkdownLink('https://untrusted.example.com/phish')).toBeNull()
    expect(resolveArticleMarkdownLink('https://www.16bitweather.co//example.org/path')).toBeNull()
    expect(resolveArticleMarkdownLink('https://www.16bitweather.co/\\example.org/path')).toBeNull()
  })

  it.each([
    'https://www.epa.gov/heatislands/what-are-heat-islands',
    'https://globalfutures.asu.edu/azclimate/urban-heat-island/',
    'https://www.health.vic.gov.au/sites/default/files/migrated/files/collections/research-and-reports/t/thunderstorm-asthma-health-impact-2017-pdf.pdf#page=50',
    'https://www.health.vic.gov.au/environmental-health/epidemic-thunderstorm-asthma-program',
    'https://www.health.vic.gov.au/environmental-health/epidemic-thunderstorm-asthma-risk-forecast',
    'https://www.cdc.gov/heat-health/about/index.html',
  ])('allows only the reviewed citation as a link and never as an image: %s', href => {
    expect(resolveArticleMarkdownLink(href)).toEqual({ href, external: true })
    expect(allowedBlogUrl(href)).toBeNull()
    expect(resolveArticleMarkdownLink(href.replace('https:', 'http:'))).toBeNull()
    expect(resolveArticleMarkdownLink(href + '?redirect=other')).toBeNull()
    expect(resolveArticleMarkdownLink(new URL('/other', href).href)).toBeNull()
  })

  it('sets fetchPriority="high" on the hero image', () => {
    render(<BlogArticle post={basePost} relatedPosts={[]} />)

    expect(screen.getByRole('img', { name: basePost.title })).toHaveAttribute('data-fetch-priority', 'high')
  })
})
