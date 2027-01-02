"use client"

import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import Link from 'next/link'
import Image from 'next/image'

import { cn } from '@/lib/utils'
import PageWrapper from '@/components/page-wrapper'
import { ShareButtons } from '@/components/share-buttons'
import { getPostCategoryIds } from '@/lib/blog/categories'
import type { BlogPost } from '@/lib/blog'
import { allowedBlogUrl, resolveArticleMarkdownLink } from '@/lib/blog/allowed-hosts'
import { blogHeroImage } from '@/lib/blog/hero'
import { formatBlogDate } from '@/lib/blog/date'
import { blogIndexHref, tagSlug } from '@/lib/blog/query'
import { KeyTerms } from '@/components/blog/key-terms'

interface BlogArticleProps {
  post: BlogPost
  relatedPosts: BlogPost[]
}

export function BlogArticle({ post, relatedPosts }: BlogArticleProps) {
  const coverageMarker = '\n## Source coverage\n'
  const coverageIndex = post.coverageStatus ? post.content.lastIndexOf(coverageMarker) : -1
  const articleBody = coverageIndex < 0 ? post.content : post.content.slice(0, coverageIndex)
  const sourceCoverage = coverageIndex < 0 ? null : post.content.slice(coverageIndex + coverageMarker.length)
  const shareConfig = {
    title: post.title,
    text: `${post.title} -- ${post.summary}`,
    url: `https://www.16bitweather.co/blog/${post.slug}`,
  }
  const markdownComponents: Components = {
    h2: ({ children }) => (
      <h2 className="text-xl font-bold font-mono uppercase tracking-wider mt-10 mb-4 text-[hsl(var(--primary))]">{children}</h2>
    ),
    h3: ({ children }) => (
      <h3 className="text-lg font-bold font-mono uppercase tracking-wider mt-8 mb-3 text-[hsl(var(--primary))]">{children}</h3>
    ),
    p: ({ children }) => (
      <p className="font-mono text-sm leading-relaxed mb-4">{children}</p>
    ),
    ul: ({ children }) => (
      <ul className="list-disc space-y-1 my-4 font-mono text-sm">{children}</ul>
    ),
    li: ({ children }) => (
      <li className="ml-4">{children}</li>
    ),
    a: ({ href, children }) => {
      // Keep the existing allow-list for generated source links, opening same-site links in-tab.
      const target = resolveArticleMarkdownLink(typeof href === 'string' ? href : null)
      if (!target) return <span>{children}</span>
      if (!target.external) {
        return (
          <Link href={target.href} className="underline text-[hsl(var(--primary))]">
            {children}
          </Link>
        )
      }
      return (
        <a href={target.href} className="underline text-[hsl(var(--primary))]" target="_blank" rel="noopener noreferrer">{children}</a>
      )
    },
    code: ({ children }) => (
      <code className="rounded bg-black/25 px-1 py-0.5 font-mono text-[0.85em]">{children}</code>
    ),
    pre: ({ children }) => (
      <pre className="mb-4 overflow-x-auto rounded bg-black/30 p-3 font-mono text-xs">{children}</pre>
    ),
    img: ({ src, alt }) => {
      // Preserve the image-host guard when the body is rendered in two sections.
      const safe = allowedBlogUrl(typeof src === 'string' ? src : null)
      if (!safe) return null
      return (
        <Image
          src={safe}
          alt={alt || ''}
          width={1200}
          height={675}
          unoptimized
          sizes="(max-width: 768px) 100vw, 768px"
          className="w-full h-auto rounded-lg my-6 border border-[hsl(var(--border))]"
        />
      )
    },
  }

  return (
    <PageWrapper>
      <article className="max-w-3xl mx-auto px-4 py-8">
        {/* Hero image — LCP candidate, priority-loaded.
            unoptimized: heroImage is served by our own /api/og endpoint (already
            a generated image); re-optimizing at build time would require a
            running server and adds no benefit.
            blogHeroImage falls back to a generated OG banner when frontmatter
            heroImage is empty, so this block always renders. */}
        <div className="relative w-full h-64 sm:h-80 mb-6 rounded-lg overflow-hidden">
          <Image
            src={blogHeroImage(post)}
            alt={post.title}
            fill
            priority
            fetchPriority="high"
            unoptimized
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover"
          />
        </div>

        <Link
          href="/blog"
          className="inline-block text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-[hsl(var(--primary))] transition-colors mb-6"
        >
          &lt; RETURN TO DISPATCH LOG
        </Link>

        <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground tracking-wider mb-4">
          <span>{formatBlogDate(post.date, 'long')}</span>
          <span>|</span>
          <span>{post.readTime} MIN READ</span>
          <span>|</span>
          <span>BY {post.author.toUpperCase()}</span>
        </div>

        {/* Title — text-primary, not themeTokens.card.accentText: accentText maps
            to text-primary-foreground, which is the on-primary-button color
            and blends into the page background (white-on-white in Daybreak). */}
        <h1 className={cn(
          'text-3xl sm:text-4xl font-extrabold font-mono uppercase tracking-tight mb-4',
          'text-primary'
        )}>
          {post.title}
        </h1>

        <p className="text-base font-mono text-muted-foreground mb-6 leading-relaxed">
          {post.summary}
        </p>

        {post.keyTerms && post.keyTerms.length > 0 && (
          <KeyTerms terms={post.keyTerms} />
        )}

        {/* Tags — linked in slug form so "Severe Weather" and "severe-weather"
            resolve to the same /blog?tag= URL instead of two near-duplicates. */}
        <div className="flex flex-wrap gap-2 mb-6">
          {post.tags.map(tag => (
            <a
              key={tag}
              href={blogIndexHref({ tag: tagSlug(tag) })}
              className="px-2 py-0.5 text-xs font-mono uppercase tracking-wider rounded bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--primary))] hover:text-[hsl(var(--primary-foreground))] transition-colors"
            >
              {tag}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-3 mb-8 pb-6 border-b border-[hsl(var(--border))]">
          <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">SHARE</span>
          <ShareButtons config={shareConfig} />
        </div>

        {post.correction && (
          <aside aria-label="Editorial correction" className="mb-6 border-l-2 border-primary pl-4 text-sm leading-relaxed">
            <strong>Correction.</strong> {post.correction.text}{' '}
            <a className="text-primary underline underline-offset-2" href={post.correction.url}>
              {post.correction.source}
            </a>
          </aside>
        )}

        <div className="prose-terminal">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeSanitize]}
            components={markdownComponents}
          >
            {articleBody}
          </ReactMarkdown>
          {sourceCoverage && (
            <div className="mt-10">
              {post.coverageStatus === 'partial' && (
                <p className="font-mono text-sm text-muted-foreground">
                  Some source data was incomplete. The article names the known gap; open the source details for the full record.
                </p>
              )}
              <details className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--muted)/0.35)] px-4 py-3">
                <summary className="cursor-pointer font-mono text-sm font-bold text-[hsl(var(--primary))]">
                  Source coverage and data limitations
                </summary>
                <div className="mt-4 border-t border-[hsl(var(--border))] pt-4 break-words">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    rehypePlugins={[rehypeSanitize]}
                    components={markdownComponents}
                  >
                    {sourceCoverage}
                  </ReactMarkdown>
                </div>
              </details>
            </div>
          )}
        </div>

        {/* Live weather cross-links */}
        <section
          aria-labelledby="blog-live-weather"
          className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 mt-8"
        >
          <h2
            id="blog-live-weather"
            className="text-xs font-mono uppercase tracking-widest text-[hsl(var(--primary))] mb-3"
          >
            Track Live Weather
          </h2>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-mono">
            <Link
              href="/radar"
              className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
            >
              Live &amp; 3h Future Radar →
            </Link>
            <Link
              href="/warnings"
              className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
            >
              Active NWS Warnings →
            </Link>
            <Link
              href="/weather"
              className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
            >
              City Climate Guides →
            </Link>
            <Link
              href="/news"
              className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
            >
              Earth &amp; Space News →
            </Link>
            <Link
              href="/alerts"
              className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
            >
              Bitwatch Alerts →
            </Link>
            {getPostCategoryIds(post.tags).includes('space-weather') && (
              <>
                <Link
                  href="/space-weather"
                  className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  Space Weather Monitor →
                </Link>
                <Link
                  href="/stargazer"
                  className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  Stargazer Sky Forecast →
                </Link>
              </>
            )}
            {getPostCategoryIds(post.tags).includes('severe-weather') && (
              <>
                <Link
                  href="/severe"
                  className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  SPC Severe Outlook →
                </Link>
                <Link
                  href="/weather-systems"
                  className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  Weather Systems →
                </Link>
              </>
            )}
            {getPostCategoryIds(post.tags).includes('climate-earth') && (
              <>
                <Link
                  href="/earth-sciences"
                  className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  Earth Sciences →
                </Link>
                <Link
                  href="/education/glossary"
                  className="text-[hsl(var(--primary))] underline underline-offset-4 hover:opacity-80 transition-opacity"
                >
                  Weather Glossary →
                </Link>
              </>
            )}
          </div>
        </section>

        <div className="flex items-center gap-3 mt-8 pt-6 border-t border-[hsl(var(--border))]">
          <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">SHARE</span>
          <ShareButtons config={shareConfig} />
        </div>

        {relatedPosts.length > 0 && (
          <div className="mt-12 pt-8 border-t border-[hsl(var(--border))]">
            <h2 className="text-lg font-bold font-mono uppercase tracking-wider mb-6">
              RELATED DISPATCHES
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {relatedPosts.map(related => (
                <Link
                  key={related.slug.replace(/[^a-z0-9-]/g, '')}
                  href={`/blog/${encodeURIComponent(related.slug)}`}
                  className={cn(
                    'block rounded-lg border p-4 transition-all duration-200',
                    'hover:border-[hsl(var(--primary))] hover:shadow-[0_0_10px_hsl(var(--primary)/0.1)]',
                    'border-[hsl(var(--border))] bg-[hsl(var(--card))]'
                  )}
                >
                  <p className="text-xs font-mono text-muted-foreground tracking-wider mb-2">
                    {formatBlogDate(related.date, 'short')}
                  </p>
                  <h3 className="text-sm font-bold font-mono uppercase tracking-tight line-clamp-2">
                    {related.title}
                  </h3>
                </Link>
              ))}
            </div>
          </div>
        )}
      </article>
    </PageWrapper>
  )
}
