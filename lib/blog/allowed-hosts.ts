/**
 * Allow-list of hosts that may appear in <a href> or <img src> inside
 * AI-generated blog posts. Sourced from scripts/newsletter/images.ts (the
 * curated catalog the newsletter pipeline picks from) plus our own host.
 *
 * Phase 3 (P3-img-host-Med + Phase 2 C-Link7-Low): rehype-sanitize allows
 * any HTTPS host in <a> and <img> by default. An indirect prompt injection
 * via news headlines could steer the model into embedding tracker pixels or
 * phishing links. The allow-list is the second line of defense after PR
 * review.
 *
 * Keep in sync with scripts/newsletter/images.ts when new image sources are
 * added. There is no automated linkage between the two — adding a host here
 * without adding to images.ts is fine; adding to images.ts without here will
 * cause hero images to render as placeholders.
 */

export const ALLOWED_BLOG_LINK_HOSTS: ReadonlySet<string> = new Set([
  // Curated newsletter image sources (kept in sync with scripts/newsletter/images.ts)
  'commons.wikimedia.org',
  'creativecommons.org',
  'cdn.star.nesdis.noaa.gov',
  'droughtmonitor.unl.edu',
  'ocean.weather.gov',
  'radar.weather.gov',
  'sdo.gsfc.nasa.gov',
  'services.swpc.noaa.gov',
  'soho.nascom.nasa.gov',
  'www.cpc.ncep.noaa.gov',
  'www.spc.noaa.gov',
  'www.wpc.ncep.noaa.gov',

  // Self-references in posts (canonical links back to the site).
  '16bitweather.co',
  'www.16bitweather.co',

  // External authorities reasonable to link to from a weather post.
  'www.weather.gov',
  'www.noaa.gov',
  'arctic.noaa.gov',
  'galvestontx.gov',
  'earthquake.usgs.gov',
  'www.nhc.noaa.gov',

  // Aviation explainers and their source-coverage topic outline.
  'volcanoes.usgs.gov',
  'www.usgs.gov',
  'forecast.weather.gov',
  'aviationweather.gov',
  'github.com',

  // Research and event reports cited by atmospheric-science explainers.
  'pmc.ncbi.nlm.nih.gov',
  'repository.library.noaa.gov',
  'www.ferc.gov',
  'www.ecmwf.int',

  // Primary data citations used by the Sunday newsletter.
  'mesonet.agron.iastate.edu',
  'api.open-meteo.com',
]);

/**
 * Returns the input URL only if its host is in the allow-list. Returns null
 * otherwise. Relative/protocol-relative inputs return null (they shouldn't
 * appear in AI-generated content). Inputs that fail URL parsing return null.
 */
export function allowedBlogUrl(href: string | undefined | null): string | null {
  if (!href || typeof href !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return null;
  }
  // HTTPS only — `http:` images become mixed content on the HTTPS site
  // (browsers block them), and `http:` <a href> downgrades the security
  // properties of any outbound link from a generated post.
  if (parsed.protocol !== 'https:') return null;
  return ALLOWED_BLOG_LINK_HOSTS.has(parsed.hostname.toLowerCase()) ? href : null;
}

// Exact public references for article citations only. Keep image hosts unchanged.
const ARTICLE_CITATIONS = new Set([
  'https://www.epa.gov/heatislands/what-are-heat-islands',
  'https://globalfutures.asu.edu/azclimate/urban-heat-island/',
  'https://www.health.vic.gov.au/sites/default/files/migrated/files/collections/research-and-reports/t/thunderstorm-asthma-health-impact-2017-pdf.pdf#page=50',
  'https://www.health.vic.gov.au/environmental-health/epidemic-thunderstorm-asthma-program',
  'https://www.health.vic.gov.au/environmental-health/epidemic-thunderstorm-asthma-risk-forecast',
  'https://www.cdc.gov/heat-health/about/index.html',
])

/**
 * Resolves an allowlisted blog markdown link for navigation: first-party
 * 16bitweather.co URLs become relative same-tab routes while external authorities
 * stay external links. Disallowed or unsafe URLs return null.
 */
export function resolveArticleMarkdownLink(
  href: string | undefined | null,
): { href: string; external: boolean } | null {
  const safe = href && ARTICLE_CITATIONS.has(href) ? href : allowedBlogUrl(href);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host === 'www.16bitweather.co' || host === '16bitweather.co') {
      if (
        !parsed.pathname.startsWith('/') ||
        parsed.pathname.startsWith('//') ||
        parsed.pathname.startsWith('/\\')
      ) {
        return null;
      }
      const relative = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      return { href: relative || '/', external: false };
    }
  } catch {
    return null;
  }
  return { href: safe, external: true };
}
