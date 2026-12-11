/**
 * Destination resolution for /news cards and category-to-tool handoff links.
 *
 * Keeps NWS CAP items inside 16-Bit Weather's Warning Center instead of opening
 * raw `api.weather.gov` JSON documents in a new tab, while validating all external
 * feed URLs through `safeExternalUrl`.
 */

import { safeExternalUrl } from '@/lib/safe-url';
import { getWarningDetailHref } from '@/lib/warnings/alert-links';
import type { RSSItem } from '@/lib/services/rss/parse-feed';
import type { NewsFilterCategory } from '@/lib/news/query';

export interface NewsCardTarget {
  href: string;
  external: boolean;
  actionLabel: string;
}

export interface NewsCategoryToolLink {
  href: string;
  label: string;
  description: string;
}

const NWS_API_ALERT_PREFIX = 'https://api.weather.gov/alerts/';

/** Resolve whether a news item routes internally (/warnings/<id>) or externally. */
export function resolveNewsCardTarget(item: RSSItem): NewsCardTarget | null {
  const isNwsItem = item.sourceId === 'nws-alerts' || item.identity?.authority === 'nws';
  const messageId = item.hazard?.messageId?.trim();
  if (isNwsItem && messageId) {
    return {
      href: getWarningDetailHref(messageId),
      external: false,
      actionLabel: 'VIEW WARNING',
    };
  }

  if (typeof item.url === 'string' && item.url.startsWith(NWS_API_ALERT_PREFIX)) {
    return {
      href: getWarningDetailHref(item.url),
      external: false,
      actionLabel: 'VIEW WARNING',
    };
  }

  const safeUrl = safeExternalUrl(item.url);
  if (!safeUrl) return null;
  return {
    href: safeUrl,
    external: true,
    actionLabel: 'READ',
  };
}

/** Category-matched internal tool jump link shown below the /news filter tabs. */
export function getNewsCategoryToolLink(category: NewsFilterCategory): NewsCategoryToolLink | null {
  switch (category) {
    case 'severe':
      return {
        href: '/severe',
        label: 'Open Severe Weather Outlook',
        description: 'Live SPC Day 1–3 outlooks and NWS severe warnings',
      };
    case 'hurricanes':
      return {
        href: '/tropical',
        label: 'Open Tropical Tracker',
        description: 'NHC outlooks and active basin systems',
      };
    case 'space':
      return {
        href: '/space-weather',
        label: 'Open Space Weather Monitor',
        description: 'Live Kp index, solar wind, and GOES X-ray flares',
      };
    case 'earthquakes':
    case 'volcanoes':
      return {
        href: '/earth-sciences',
        label: 'Open Earth Sciences',
        description: 'Live USGS earthquake catalog and volcanic context',
      };
    case 'climate':
      return {
        href: '/blog?category=climate-earth',
        label: 'Read Climate Dispatches',
        description: 'Weekly climate & earth analysis from 16bitbot',
      };
    case 'science':
      return {
        href: '/education',
        label: 'Explore Education Hub',
        description: 'Cloud atlas, weather systems, and meteorology guides',
      };
    case 'all':
      return null;
  }
}
