'use client';

import { SectionTitle } from '@/components/section-title'
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, MapPin, Newspaper } from 'lucide-react';
import PageWrapper from '@/components/page-wrapper';
import NewsFilter from '@/components/news/NewsFilter';
import NewsSkeleton from '@/components/news/NewsSkeleton';
import NewsEmpty from '@/components/news/NewsEmpty';
import NewsFeedBanner from '@/components/news/NewsFeedBanner';
import NewsSourceRow from '@/components/news/NewsSourceRow';
import NewsCategorySections from '@/components/news/NewsCategorySections';
import { useLocationContext } from '@/components/location-context';
import { useNewsFeed } from '@/hooks/use-news-feed';
import { useNewsReadingPosition } from '@/hooks/use-news-reading-position';
import { getNewsCategoryToolLink } from '@/lib/news/card-target';
import {
  buildNewsHref,
  extractLocationNewsToken,
  parseNewsUrlSearchParams,
  type NewsFilterCategory,
  type NewsViewState,
} from '@/lib/news/query';
import type { NewsSectionId } from '@/lib/news/sections';
import { blogPostHref } from '@/lib/blog/query';
import { cn } from '@/lib/utils';

export interface LatestNewsDispatch {
  slug: string;
  title: string;
  summary: string;
  dateLabel: string;
  readTime: number;
  cadenceLabel: string;
}

interface NewsPageClientProps {
  initialView: NewsViewState;
  latestDispatch: LatestNewsDispatch | null;
  children?: React.ReactNode;
}

function assembledAge(raw: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(raw)) / 60_000));
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`;
}

// Suspend only the URL observer so crawlers still get the headline and dispatch.
function NewsUrlObserver({ onChange }: { onChange: (view: NewsViewState) => void }) {
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? '';
  useEffect(() => {
    onChange(parseNewsUrlSearchParams(new URLSearchParams(searchKey)));
  }, [searchKey, onChange]);
  return null;
}

export default function NewsPageClient({
  initialView,
  latestDispatch,
  children,
}: NewsPageClientProps): React.JSX.Element {
  const [view, setView] = useState<NewsViewState>(initialView);
  const viewRef = useRef<NewsViewState>(initialView);
  const focusAfterLoad = useRef<NewsSectionId | 'overview' | null>(null);
  const syncView = React.useCallback((parsed: NewsViewState) => {
    if (buildNewsHref(viewRef.current) !== buildNewsHref(parsed)) {
      focusAfterLoad.current = null;
      viewRef.current = parsed;
      setView(parsed);
    }
  }, []);
  const { currentLocation } = useLocationContext();
  const preservePosition = useNewsReadingPosition();
  const feed = useNewsFeed(view, preservePosition);
  const data = feed.displayed;
  const errors = data?.sources.filter(source => source.state !== 'fresh').length ?? 0;
  const total = data?.sections.reduce((sum, section) => sum + section.total, 0) ?? 0;

  const locationToken = extractLocationNewsToken(currentLocation);
  const locationFilterActive = Boolean(
    locationToken && view.query.trim().toLowerCase() === locationToken.toLowerCase(),
  );
  const toolLink = getNewsCategoryToolLink(view.category);

  const updateView = (updater: (previous: NewsViewState) => NewsViewState, mode: 'push' | 'replace' = 'push') => {
    const next = updater(viewRef.current);
    viewRef.current = next;
    setView(next);
    if (typeof window !== 'undefined') {
      const nextUrl = buildNewsHref(next);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (nextUrl !== currentUrl) {
        if (mode === 'push') window.history.pushState(null, '', nextUrl);
        else window.history.replaceState(null, '', nextUrl);
      }
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseNewsUrlSearchParams(new URLSearchParams(window.location.search));
      focusAfterLoad.current = null;
      viewRef.current = parsed;
      setView(parsed);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!feed.viewSettled || !focusAfterLoad.current) return;
    // A removed navigation button leaves focus on body. Respect any control the reader chose while loading.
    if (document.activeElement === document.body) {
      const target = document.getElementById(`news-${focusAfterLoad.current}-title`) ?? document.getElementById('news-refresh');
      target?.focus();
    }
    focusAfterLoad.current = null;
  }, [feed.viewSettled, data]);

  return (
    <PageWrapper>
      <React.Suspense fallback={null}>
        <NewsUrlObserver onChange={syncView} />
      </React.Suspense>
      <div className="container mx-auto px-4 py-6">
        <header className="mb-5">
          <SectionTitle scene="city">
            <h1 id="news-overview-title" tabIndex={-1}>Earth &amp; space news</h1>
          </SectionTitle>
          <p className="font-mono text-sm sm:text-base">
            Official hazard reports, outlooks, and science reading · Verified active coverage starts with NWS warnings
          </p>
          {data && (
            <p className="mt-2 text-xs font-mono text-muted-foreground">
              Feed assembled {assembledAge(data.lastUpdated, feed.now)} · source check times below
            </p>
          )}
        </header>

        <NewsFilter
          currentCategory={view.category}
          searchQuery={view.query}
          onCategoryChange={(category: NewsFilterCategory) => {
            focusAfterLoad.current = null;
            updateView(previous => ({ ...previous, category, section: undefined, offset: 0 }), 'push');
          }}
          onSearchChange={query => {
            if (query === view.query) return;
            focusAfterLoad.current = null;
            updateView(previous => ({ ...previous, query, section: undefined, offset: 0 }), 'replace');
          }}
          onRefresh={feed.refresh}
          isLoading={feed.loading || feed.refreshing}
          className="mb-4"
        />

        {(locationToken || toolLink) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            {locationToken ? (
              <button
                type="button"
                aria-pressed={locationFilterActive}
                onClick={() => {
                  focusAfterLoad.current = null;
                  updateView(
                    previous => ({
                      ...previous,
                      query: locationFilterActive ? '' : locationToken,
                      section: undefined,
                      offset: 0,
                    }),
                    'push',
                  );
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors',
                  locationFilterActive
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:border-primary',
                )}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Near {locationToken}</span>
              </button>
            ) : <span />}

            {toolLink && (
              <Link
                href={toolLink.href}
                className="inline-flex items-center gap-1.5 rounded border border-primary/40 bg-primary/10 px-3 py-1.5 font-mono text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                title={toolLink.description}
              >
                <span>{toolLink.label}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}

        <div className="mb-6 flex flex-col items-stretch gap-3 rounded border border-primary/25 p-3 text-sm sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={!feed.pending || feed.refreshing}
            onClick={feed.applyPending}
            className="shrink-0 self-start border-2 border-primary px-3 py-2 font-mono text-primary disabled:opacity-40"
          >
            Apply latest feed
          </button>
          <p role="status" className="min-w-0 flex-1">
            {feed.refreshing
              ? 'Checking sources…'
              : feed.pending
              ? 'A fresh check is ready. Apply it when you are ready to update these cards.'
              : 'Checks every 2 minutes while visible. New cards wait here so you can keep your place.'}
          </p>
          {feed.checkedAt && (
            <span className="text-xs text-muted-foreground">
              Latest feed check {assembledAge(new Date(feed.checkedAt).toISOString(), feed.now)}
            </span>
          )}
        </div>

        {feed.error && <p role="alert" className="mb-4 border-2 border-amber-600 p-3 text-sm">{feed.error}</p>}
        {errors > 0 && <NewsFeedBanner errorCount={errors} />}
        {data && <NewsSourceRow sources={data.sources.map(source => source.name)} health={data.sources} />}

        <div className="my-5 flex flex-wrap items-center gap-3">
          {view.section && (
            <button
              type="button"
              onClick={() => {
                focusAfterLoad.current = 'overview';
                updateView(previous => ({ ...previous, section: undefined, offset: 0 }), 'push');
              }}
              className="border-2 px-3 py-2 text-sm font-mono"
            >
              Back to overview
            </button>
          )}
          {(view.query || view.category !== 'all') && data && (
            <p role="status" className="text-sm font-mono">
              {data.countsArePartial
                ? `${total} retained matches · full counts need a fresh check`
                : `${total} matching reports in the available source set`}
            </p>
          )}
        </div>

        <div id="news-results" role="tabpanel" aria-label="Filtered reports">
          {feed.loading && !data ? (
            <NewsSkeleton count={6} />
          ) : data ? (
            <>
              <NewsCategorySections
                sections={data.sections}
                selectedSection={view.section}
                busy={feed.refreshing}
                countsArePartial={data.countsArePartial}
                onViewAll={section => {
                  focusAfterLoad.current = section;
                  updateView(previous => ({ ...previous, section, offset: 0 }), 'push');
                }}
                onPageChange={offset => {
                  focusAfterLoad.current = view.section ?? null;
                  updateView(previous => ({ ...previous, offset }), 'push');
                }}
              />
              {total === 0 && (
                <NewsEmpty
                  type="no-results"
                  message="No matching reports in the available feeds. Missing or incomplete sources do not establish clear conditions."
                />
              )}
              <p className="mt-8 border-t pt-4 text-xs text-muted-foreground">
                Counts describe the displayed check and can change between pages. Search includes reports beyond the overview. Source coverage lists provider limits; this is a national/global overview, not a complete archive.
              </p>
            </>
          ) : (
            !feed.loading && <NewsEmpty type="error" onRetry={feed.refresh} />
          )}
        </div>

        {latestDispatch && (
          <aside
            aria-label="Latest weekly weather blog dispatch"
            className="mt-8 rounded-lg border-2 border-primary/30 bg-card p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{latestDispatch.cadenceLabel}</span>
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {latestDispatch.dateLabel} · {latestDispatch.readTime} MIN READ
              </span>
            </div>
            <h2 className="font-mono text-lg font-bold text-foreground mb-1">
              <Link href={blogPostHref(latestDispatch.slug)} className="hover:text-primary hover:underline">
                {latestDispatch.title}
              </Link>
            </h2>
            <p className="font-mono text-xs text-muted-foreground leading-relaxed mb-3">
              {latestDispatch.summary}
            </p>
            <div className="flex flex-wrap gap-4 font-mono text-xs">
              <Link href={blogPostHref(latestDispatch.slug)} className="font-bold text-primary underline underline-offset-2">
                Read latest dispatch →
              </Link>
              <Link href="/blog" className="text-muted-foreground hover:text-primary underline underline-offset-2">
                Browse all dispatches →
              </Link>
            </div>
          </aside>
        )}
      </div>
      {children}
    </PageWrapper>
  );
}
