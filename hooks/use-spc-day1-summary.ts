'use client';

import { useCallback } from 'react';
import { isInConus } from '@/lib/geo/point-in-polygon';
import type { PointSpcRisk } from '@/lib/geo/spc-point-risk';
import { useRemoteData } from '@/hooks/useRemoteData';
import {
  OUTLOOK_TYPE_LABELS,
  RISK_LABELS,
  RISK_ORDER,
  type SPCOutlookGeoJSON,
} from '@/lib/services/spc-outlook-service';

type OutlookApi = SPCOutlookGeoJSON & { noRiskLabel?: string | null; pointRisk?: PointSpcRisk | null; issued?: string; expires?: string };

export interface SPCDay1Summary {
  label: string | null;
  fill: string;
  issue: string | null;
  riskCode: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

interface Day1Risk {
  riskCode: string | null;
  label: string;
  fill: string;
  issue: string | null;
}

const UNAVAILABLE: Day1Risk = {
  riskCode: null,
  label: 'SPC outlook unavailable',
  fill: '#64748b',
  issue: null,
};

const POLL_MS = 10 * 60 * 1000;

export function summarizeOutlook(data: OutlookApi, local: boolean, now = Date.now()): Day1Risk {
  const issued = data.issued || data.features?.[0]?.properties.ISSUE_ISO || null;
  const expires = data.expires || data.features?.[0]?.properties.EXPIRE_ISO;
  const end = expires && Date.parse(expires.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5Z'));
  if (!end || !Array.isArray(data.features) || (!data.features.length && !data.noRiskLabel)) return UNAVAILABLE;
  if (end <= now) return { ...UNAVAILABLE, label: 'SPC outlook expired', issue: issued };
  if (!local) return { ...toDay1Risk(data), issue: issued };
  if (data.pointRisk === undefined) return UNAVAILABLE;
  return data.pointRisk ? { ...data.pointRisk, issue: issued }
    : { ...UNAVAILABLE, label: 'Outside outlined risk areas', issue: issued };
}

export function useSPCDay1Summary(pin?: { lat: number; lon: number } | null): SPCDay1Summary {
  const outside = pin && !isInConus(pin.lat, pin.lon);
  const url = '/api/weather/spc-outlook?day=1&type=cat' + (pin ? '&point=' + encodeURIComponent(pin.lat + ',' + pin.lon) : '');
  const { data, error, isLoading, refresh } = useRemoteData<Day1Risk & { url: string }>({
    key: outside ? null : url,
    refreshMs: POLL_MS,
    keepPreviousData: false,
    fetcher: async (signal) => {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error('outlook');
      return { ...summarizeOutlook(await res.json(), Boolean(pin)), url };
    },
  });

  const asyncRefresh = useCallback(async () => {
    refresh();
  }, [refresh]);

  const summary = outside ? { ...UNAVAILABLE, label: 'Outside SPC coverage' }
    : error ? UNAVAILABLE : data?.url === url ? data : null;

  return {
    label: summary?.label ?? null,
    fill: summary?.fill ?? '#64748b',
    issue: summary?.issue ?? null,
    riskCode: summary?.riskCode ?? null,
    loading: !outside && isLoading,
    refresh: asyncRefresh,
  };
}

export function toDay1Risk(data: OutlookApi): Day1Risk {
  const risks = (data.features ?? [])
    .map((f) => f.properties)
    .filter((p) => p.LABEL in RISK_ORDER)
    .sort((a, b) => RISK_ORDER[a.LABEL] - RISK_ORDER[b.LABEL]);

  const highest = risks.at(-1);
  if (!highest) {
    return {
      riskCode: null,
      label: data.noRiskLabel ?? `No ${OUTLOOK_TYPE_LABELS.cat} risk in current outlook`,
      fill: '#22c55e',
      issue: null,
    };
  }

  return {
    riskCode: highest.LABEL,
    label: RISK_LABELS[highest.LABEL] ?? highest.LABEL2 ?? highest.LABEL,
    fill: (highest.fill as string) || '#f97316',
    issue: (highest.ISSUE as string) || (highest.VALID as string) || null,
  };
}
