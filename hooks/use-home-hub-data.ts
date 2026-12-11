'use client';

import { selectActiveAlerts, pointConfirmationKeys } from '@/lib/warnings/active-alerts';
import type { AlertCoverage } from '@/lib/warnings/coverage-status';
import { useCallback, useEffect, useState } from 'react';
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service';
import type { RSSItem } from '@/lib/services/rss/rssAggregator';
import type { StargazerForecast } from '@/lib/stargazer/types';
import {
  formatUpdatedAgo,
  pickHappeningNowHeadline,
  summarizeAlerts,
  truncateText,
  type HubUserLocation,
} from '@/lib/home/hub-utils';
import { isSpcOutlookRegion } from '@/lib/home/hub-location';
import { runHubRequest } from '@/lib/home/hub-request';
import { splitLocalWarnings } from '@/lib/warnings/local-ranking';

export interface LocalSpcOutlook {
  label: string | null;
  fill: string;
  riskCode: string | null;
  loading: boolean;
  inRegion: boolean;
}

export interface HomeHubData {
  spc: LocalSpcOutlook;
  alerts: {
    coverage: AlertCoverage;
    loading: boolean;
    count: number | null;
    headline: string;
    severity: NWSAlertDetail['severity'] | null;
    topAlertId: string | null;
    nearbyCount: number;
    nearbyTopId: string | null;
    needsLocation: boolean;
  };
  stargazer: {
    loading: boolean;
    score: number | null;
    label: string | null;
    summary: string | null;
    needsLocation: boolean;
  };
  headline: {
    loading: boolean;
    title: string | null;
    category: RSSItem['category'] | null;
    description: string | null;
    priority: RSSItem['priority'] | null;
    url: string | null;
    id: string | null;
    lastUpdated: Date | null;
    lastUpdatedLabel: string | null;
  };
  loading: boolean;
}

const SEVERITY_ACCENT: Record<string, string> = {
  Extreme: '#ef4444',
  Severe: '#f97316',
  Moderate: '#eab308',
  Minor: '#3b82f6',
};

function hydrateNewsItems(items: RSSItem[]): RSSItem[] {
  return items.map((item) => ({
    ...item,
    timestamp: new Date(item.timestamp),
  }));
}

export function useHomeHubData(userLocation?: HubUserLocation | null): HomeHubData {
  const [coverage, setCoverage] = useState<AlertCoverage>('loading');
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertSummary, setAlertSummary] = useState<
    ReturnType<typeof summarizeAlerts> & { nearbyCount: number; nearbyTopId: string | null }
  >({
    count: 0,
    headline: 'No active alerts for this pin',
    severity: null,
    topAlertId: null,
    nearbyCount: 0,
    nearbyTopId: null,
  });

  const [spcLoading, setSpcLoading] = useState(false);
  const [localSpc, setLocalSpc] = useState<Omit<LocalSpcOutlook, 'loading' | 'inRegion'>>({
    label: null,
    fill: '#64748b',
    riskCode: null,
  });

  const [stargazerLoading, setStargazerLoading] = useState(false);
  const [stargazerScore, setStargazerScore] = useState<StargazerForecast['score'] | null>(null);

  const [headlineLoading, setHeadlineLoading] = useState(false);
  const [headlineItem, setHeadlineItem] = useState<RSSItem | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadLocationData = useCallback(
    async (user: HubUserLocation, signal?: AbortSignal) => {
      setAlertsLoading(true);
      setCoverage('loading');
      setStargazerLoading(true);
      setHeadlineLoading(true);
      if (isSpcOutlookRegion(user)) setSpcLoading(true);

      const point = `${user.lat},${user.lon}`;
      const alertsUnavailable = {
        count: 0,
        headline: 'Alerts unavailable',
        severity: null,
        topAlertId: null,
        nearbyCount: 0,
        nearbyTopId: null,
      };
      const noSpc = { label: null, fill: '#64748b', riskCode: null };
      const requests: Promise<void>[] = [];

      requests.push(
        runHubRequest({
          signal,
          task: async () => {
            const [alertsRes, pointRes] = await Promise.all([
              fetch('/api/weather/alerts?harm=1&detail=1', { signal }),
              fetch(`/api/weather/alerts?harm=1&detail=1&point=${encodeURIComponent(point)}`, { signal }),
            ]);
            if (signal?.aborted) return;
            if (!alertsRes.ok || !pointRes.ok) throw new Error('alerts');
            const data = (await alertsRes.json()) as { alerts?: NWSAlertDetail[] };
            const local = (await pointRes.json()) as { alerts?: NWSAlertDetail[]; coverage?: string };
            if (signal?.aborted) return;
            if (local.coverage === 'outside-nws') {
              setCoverage('outside-nws');
              setAlertSummary(alertsUnavailable);
              return;
            }
            setCoverage('supported');
            const localIds = new Set((local.alerts ?? []).flatMap(pointConfirmationKeys));
            const candidates = selectActiveAlerts([...(data.alerts ?? []), ...(local.alerts ?? [])]);
            const { onYou, nearby } = splitLocalWarnings(candidates, {
              lat: user.lat, lon: user.lon,
            }, localIds);
            setAlertSummary({
              ...summarizeAlerts(onYou),
              nearbyCount: nearby.length,
              nearbyTopId: nearby[0]?.id ?? null,
            });
          },
          onFailure: () => { setCoverage('unavailable'); setAlertSummary(alertsUnavailable); },
          onSettled: () => setAlertsLoading(false),
        }),
      );

      requests.push(
        runHubRequest({
          signal,
          task: async () => {
            const stargazerRes = await fetch(`/api/stargazer?lat=${user.lat}&lon=${user.lon}&view=forecast`, {
              signal,
            });
            if (signal?.aborted) return;
            if (!stargazerRes.ok) throw new Error('stargazer');
            const data = (await stargazerRes.json()) as Partial<Pick<StargazerForecast, 'score'>>;
            setStargazerScore(data.score ?? null);
          },
          onFailure: () => setStargazerScore(null),
          onSettled: () => setStargazerLoading(false),
        }),
      );

      requests.push(
        runHubRequest({
          signal,
          task: async () => {
            const newsRes = await fetch('/api/news/rss?maxItems=30&maxAge=72', { signal });
            if (signal?.aborted) return;
            if (!newsRes.ok) throw new Error('news');
            const data = await newsRes.json();
            const happeningNow = Array.isArray(data.happeningNow)
              ? hydrateNewsItems(data.happeningNow)
              : [];
            setHeadlineItem(pickHappeningNowHeadline(happeningNow, user));
            setLastUpdated(data.lastUpdated ? new Date(data.lastUpdated) : new Date());
          },
          onFailure: () => {
            setHeadlineItem(null);
            setLastUpdated(null);
          },
          onSettled: () => setHeadlineLoading(false),
        }),
      );

      if (isSpcOutlookRegion(user)) {
        requests.push(
          runHubRequest({
            signal,
            task: async () => {
              const spcRes = await fetch(
                `/api/weather/spc-outlook?day=1&type=cat&point=${encodeURIComponent(point)}`,
                { signal },
              );
              if (signal?.aborted) return;
              if (!spcRes.ok) throw new Error('spc');
              const data = (await spcRes.json()) as {
                pointRisk?: { riskCode: string; label: string; fill: string } | null;
              };
              const risk = data.pointRisk ?? null;
              setLocalSpc({
                label: risk?.label ?? null,
                fill: risk?.fill ?? '#64748b',
                riskCode: risk?.riskCode ?? null,
              });
            },
            onFailure: () => setLocalSpc(noSpc),
            onSettled: () => setSpcLoading(false),
          }),
        );
      } else {
        setLocalSpc(noSpc);
        setSpcLoading(false);
      }

      // runHubRequest never rejects, so nothing here can escape the effect's void call.
      await Promise.all(requests);
    },
    [],
  );

  const userLat = userLocation?.lat;
  const userLon = userLocation?.lon;
  const userLocationLabel = userLocation?.locationLabel;
  const userCountry = userLocation?.country;

  useEffect(() => {
    if (userLat == null || userLon == null || userLocationLabel == null || userCountry == null) {
      setAlertSummary({
        count: 0,
        headline: 'No active alerts for this pin',
        severity: null,
        topAlertId: null,
        nearbyCount: 0,
        nearbyTopId: null,
      });
      setStargazerScore(null);
      setHeadlineItem(null);
      setLastUpdated(null);
      setLocalSpc({ label: null, fill: '#64748b', riskCode: null });
      setAlertsLoading(false);
      setStargazerLoading(false);
      setHeadlineLoading(false);
      setSpcLoading(false);
      return;
    }

    const location: HubUserLocation = {
      lat: userLat,
      lon: userLon,
      locationLabel: userLocationLabel,
      country: userCountry,
    };
    const controller = new AbortController();
    void loadLocationData(location, controller.signal);
    const timer = setInterval(
      () => void loadLocationData(location, controller.signal),
      10 * 60 * 1000,
    );
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [userLat, userLon, userLocationLabel, userCountry, loadLocationData]);

  const needsLocation = !userLocation;
  const inRegion = userLocation ? isSpcOutlookRegion(userLocation) : false;
  const loading =
    !needsLocation &&
    (alertsLoading || stargazerLoading || headlineLoading || (inRegion && spcLoading));

  return {
    loading,
    spc: {
      ...localSpc,
      loading: inRegion && spcLoading,
      inRegion,
    },
    alerts: {
      coverage,
      loading: alertsLoading,
      count: needsLocation || coverage !== 'supported' ? null : alertSummary.count,
      headline: alertSummary.headline,
      severity: alertSummary.severity,
      topAlertId: needsLocation ? null : alertSummary.topAlertId,
      nearbyCount: needsLocation ? 0 : alertSummary.nearbyCount,
      nearbyTopId: needsLocation ? null : alertSummary.nearbyTopId,
      needsLocation,
    },
    stargazer: {
      loading: stargazerLoading,
      score: stargazerScore?.overall ?? null,
      label: stargazerScore?.label ?? null,
      summary: stargazerScore?.summary ?? null,
      needsLocation,
    },
    headline: {
      loading: headlineLoading,
      title: headlineItem?.title ?? null,
      category: headlineItem?.category ?? null,
      description: headlineItem?.description ?? null,
      priority: headlineItem?.priority ?? null,
      url: headlineItem?.url ?? null,
      id: headlineItem?.id ?? null,
      lastUpdated,
      lastUpdatedLabel: lastUpdated ? formatUpdatedAgo(lastUpdated) : null,
    },
  };
}

export function getStargazerCardValue(data: HomeHubData['stargazer']): string {
  if (data.score == null) return 'Unavailable';
  return `${Math.round(data.score)} · ${data.label ?? 'Tonight'}`;
}

export function getHeadlineCardValue(data: HomeHubData['headline']): string {
  if (!data.title) return '';
  return truncateText(data.title, 48);
}

export { SEVERITY_ACCENT, truncateText };
export type { HubUserLocation } from '@/lib/home/hub-utils';
