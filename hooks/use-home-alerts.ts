'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRemoteData } from '@/hooks/useRemoteData';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import { summarizeAlerts, type HubUserLocation } from '@/lib/home/hub-utils';
import { mergePointWarnings, splitLocalWarnings } from '@/lib/warnings/local-ranking';
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service';
import type { AlertCoverage } from '@/lib/warnings/coverage-status';

interface Feed {
  alerts: NWSAlertDetail[];
  total?: number;
  checkedAt?: string;
  freshness?: string;
  coverage?: string;
}

interface HomeAlertSummary extends Omit<ReturnType<typeof summarizeAlerts>, 'count'> {
  coverage: AlertCoverage;
  count: number | null;
  nearbyCount: number;
  nearbyTopId: string | null;
}

export interface HomeAlerts extends HomeAlertSummary {
  loading: boolean;
  needsLocation: boolean;
}

const MAX_AGE_MS = 180_000;

function useHomeAlertFeed(url: string | null, point: boolean): Feed | null | undefined {
  const { data, refresh, isLoading } = useRemoteData({
    key: url,
    refreshMs: 60_000,
    pollAfterLoad: true,
    keepPreviousData: true,
    fetcher: async (signal) => {
      try {
        const response = await fetchWithTimeout(url!, { signal, cache: 'no-store', timeoutMs: 30_000, maxRetries: 0 });
        if (!response.ok) throw new Error('Alerts unavailable');
        const feed = await response.json() as Feed;
        const received = Date.now();
        if (!Array.isArray(feed.alerts) || (feed.total != null && feed.total !== feed.alerts.length) ||
            feed.alerts.some(a => !a.id?.trim() || !a.event?.trim())) throw new Error('Incomplete alerts');
        if (point && feed.coverage === 'outside-nws') return { url, feed, deadline: null };

        // Only the point lookup can confirm an empty location. The supplemental
        // short-fuse polygon feed does not always carry a source timestamp.
        const checked = Date.parse(feed.checkedAt ?? '');
        if (point && (feed.coverage || feed.freshness !== 'live-fallback' ||
            !Number.isFinite(checked) || checked > received + 60_000)) throw new Error('Unverified point');
        const source = Number.isFinite(checked) ? Math.min(checked, received) : received;
        const deadline = Math.min(source + MAX_AGE_MS, ...feed.alerts.flatMap(a =>
          [Date.parse(a.expires), Date.parse(a.ends)].filter(Number.isFinite)));
        if (deadline <= received) throw new Error('Expired alerts');
        return { url, feed, deadline };
      } catch {
        return { url, feed: null };
      }
    },
  });
  const [expired, setExpired] = useState<typeof data>(null);
  useEffect(() => {
    if (data?.url !== url || data?.deadline == null || data === expired) return;
    const timer = setTimeout(() => {
      setExpired(data);
      if (!isLoading && !document.hidden) refresh();
    }, Math.max(0, data.deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [data, expired, isLoading, refresh, url]);
  return data?.url !== url ? undefined : data === expired ? null : data.feed;
}

function unknown(coverage: Exclude<AlertCoverage, 'supported'>): HomeAlertSummary {
  return { coverage, count: null, headline: '', severity: null, topAlertId: null,
    nearbyCount: 0, nearbyTopId: null, otherEvents: [] };
}

export function useHomeAlerts(user?: HubUserLocation | null): HomeAlerts {
  const point = user ? encodeURIComponent(`${user.lat},${user.lon}`) : null;
  const local = useHomeAlertFeed(point ? `/api/weather/alerts?detail=1&point=${point}` : null, true);
  const national = useHomeAlertFeed(point ? '/api/weather/alerts?harm=1&detail=1' : null, false);
  const summary = useMemo<HomeAlertSummary>(() => {
    if (!user || local === undefined) return unknown('loading');
    if (!local) return unknown('unavailable');
    if (local.coverage === 'outside-nws') return unknown('outside-nws');
    try {
      const { current, keys } = mergePointWarnings(
        local.alerts, national?.alerts ?? [], user, national?.freshness === 'retained',
      );
      const { onYou, nearby } = splitLocalWarnings(current, user, keys);
      // Keep confirmed local hazards visible even if the supplemental request fails.
      if (!onYou.length && !national) return unknown(national === undefined ? 'loading' : 'unavailable');
      return {
        coverage: 'supported',
        ...summarizeAlerts(onYou),
        nearbyCount: nearby.length,
        nearbyTopId: nearby[0]?.id ?? null,
      };
    } catch {
      return unknown('unavailable');
    }
  }, [user, local, national]);
  return { ...summary, loading: !!user && summary.coverage === 'loading', needsLocation: !user };
}
