/**
 * URL state parsing, building, and location-token helpers for /news.
 *
 * Pure module — no `fs`/Node imports — safe for server and client components.
 */

import { NEWS_SECTION_IDS, type NewsSectionId } from '@/lib/news/sections';
import type { FeedCategory } from '@/lib/services/rss/feedSources';

export type NewsFilterCategory = FeedCategory | 'all';

const NEWS_FILTER_CATEGORIES: readonly FeedCategory[] = [
  'earthquakes',
  'volcanoes',
  'space',
  'climate',
  'severe',
  'science',
  'hurricanes',
] as const;

export interface NewsViewState {
  category: NewsFilterCategory;
  query: string;
  section?: NewsSectionId;
  offset: number;
}

const VALID_CATEGORIES = new Set<string>(NEWS_FILTER_CATEGORIES);
const VALID_SECTIONS = new Set<string>(NEWS_SECTION_IDS);
const MAX_QUERY_LENGTH = 200;
const MAX_NEWS_OFFSET = 10_000;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Parse and sanitize /news searchParams into a bounded view state. */
export function parseNewsSearchParams(
  params: Record<string, string | string[] | undefined> = {},
): NewsViewState {
  const rawCategory = firstParam(params.category)?.trim().toLowerCase();
  const category: NewsFilterCategory =
    rawCategory && VALID_CATEGORIES.has(rawCategory) ? (rawCategory as FeedCategory) : 'all';

  const rawQuery = firstParam(params.q);
  const query = rawQuery ? rawQuery.trim().slice(0, MAX_QUERY_LENGTH) : '';

  const rawSection = firstParam(params.section)?.trim();
  const section: NewsSectionId | undefined =
    rawSection && VALID_SECTIONS.has(rawSection) ? (rawSection as NewsSectionId) : undefined;

  const rawOffset = firstParam(params.offset);
  let offset = 0;
  if (section && rawOffset && /^\d+$/.test(rawOffset)) {
    const parsedOffset = Number(rawOffset);
    if (Number.isSafeInteger(parsedOffset) && parsedOffset >= 0 && parsedOffset <= MAX_NEWS_OFFSET) {
      offset = parsedOffset;
    }
  }

  return section ? { category, query, section, offset } : { category, query, offset: 0 };
}

/**
 * Parse a browser `URLSearchParams` instance using the exact same first-value
 * policy for duplicate parameters as server `parseNewsSearchParams`.
 */
export function parseNewsUrlSearchParams(searchParams: URLSearchParams): NewsViewState {
  return parseNewsSearchParams({
    category: searchParams.get('category') ?? undefined,
    q: searchParams.get('q') ?? undefined,
    section: searchParams.get('section') ?? undefined,
    offset: searchParams.get('offset') ?? undefined,
  });
}

/** Canonical href for a /news view state (omits default values). */
export function buildNewsHref(view: NewsViewState): string {
  const params = new URLSearchParams();
  if (view.category !== 'all') params.set('category', view.category);
  const trimmed = view.query.trim().slice(0, MAX_QUERY_LENGTH);
  if (trimmed) params.set('q', trimmed);
  if (view.section) {
    params.set('section', view.section);
    if (view.offset > 0) params.set('offset', String(view.offset));
  }
  const qs = params.toString();
  return qs ? `/news?${qs}` : '/news';
}

/**
 * Extract a concise city/place search token from a saved/selected location string
 * (e.g. "San Ramon, California" -> "San Ramon") for quick news filtering.
 */
export function extractLocationNewsToken(location: string | null | undefined): string | null {
  if (!location) return null;
  const trimmed = location.trim();
  if (!trimmed) return null;
  const primary = trimmed.split(',')[0]?.trim() ?? '';
  const candidate = primary.length >= 2 ? primary : trimmed;
  if (candidate.length < 2 || candidate.length > 60) return null;
  return candidate;
}
