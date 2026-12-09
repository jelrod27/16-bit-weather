/**
 * Resolve og:image / twitter:image from article HTML (first ~48 KB only).
 * Cached in-memory with a short TTL to avoid hammering publishers.
 */

import { createTtlCache } from '@/lib/cache/ttl-cache';
import { decodeHtmlEntities } from '@/lib/services/rss/html-utils';
import { safeExternalUrl, upgradeFeedImageUrl } from '@/lib/safe-url';
import { readPublicHtml } from '@/lib/security/public-https';

const OG_CACHE = createTtlCache<string | null>({ ttlMs: 6 * 60 * 60 * 1000 });
const FETCH_TIMEOUT_MS = 2500;
const MAX_HTML_BYTES = 48_000;

const OG_PATTERNS = [
  /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
  /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
  /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
];

/** Hosts where OG fetch is unlikely to yield a story photo. */
const SKIP_OG_HOSTS = [
  'forecast.weather.gov',
  'alerts.weather.gov',
  'www.weather.gov/alerts',
];

export function shouldAttemptOgImage(articleUrl: string): boolean {
  try {
    const host = new URL(articleUrl).hostname.toLowerCase();
    if (SKIP_OG_HOSTS.some((skip) => host === skip || host.endsWith(`.${skip}`))) {
      return false;
    }
    // NHC index pages are outlook text, not story art.
    if (host === 'www.nhc.noaa.gov' && /nhc\.noaa\.gov\/?$/.test(articleUrl)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function resolveOgImage(articleUrl: string): Promise<string | null> {
  if (!shouldAttemptOgImage(articleUrl)) return null;
  // A cached `null` is a negative result, distinct from a miss (undefined).
  return OG_CACHE.load(articleUrl, () => fetchOgImage(articleUrl));
}

async function fetchOgImage(articleUrl: string): Promise<string | null> {
  try {
    const html = await readPublicHtml(articleUrl, FETCH_TIMEOUT_MS, MAX_HTML_BYTES);
    return parseOgImageFromHtml(html, articleUrl);
  } catch {
    return null;
  }
}

export function parseOgImageFromHtml(html: string, pageUrl: string): string | null {
  for (const pattern of OG_PATTERNS) {
    const match = html.match(pattern);
    if (!match?.[1]) continue;
    const candidate = decodeHtmlEntities(match[1].trim());
    const absolute = resolveMaybeRelativeUrl(candidate, pageUrl);
    const safe = absolute ? safeExternalUrl(upgradeFeedImageUrl(absolute)) : null;
    if (safe && !isGenericSiteLogo(safe)) return safe;
  }
  return null;
}

function resolveMaybeRelativeUrl(raw: string, pageUrl: string): string | null {
  try {
    return new URL(raw, pageUrl).href;
  } catch {
    return null;
  }
}

/** Skip generic mastheads that Carbon Brief and similar sites expose as og:image. */
function isGenericSiteLogo(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('website-masthead') ||
    lower.includes('/logo.') ||
    lower.includes('site-logo') ||
    lower.includes('default-og') ||
    lower.includes('meatball') ||
    lower.includes('nasa-logo') ||
    lower.includes('/wp-content/uploads/2022/02/nasa_meatball')
  );
}
