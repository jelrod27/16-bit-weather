'use client'

import { useEffect, useMemo } from 'react'
import { useRemoteData } from '@/hooks/useRemoteData'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { isInConus } from '@/lib/geo/point-in-polygon'
import { getHighestSpcRiskAtPoint } from '@/lib/geo/spc-point-risk'
import { RISK_LABELS, RISK_ORDER } from '@/lib/services/spc-outlook-service'
import type { ActivePin } from '@/hooks/use-active-pin'
import type { SPCForecast, SPCOutlookDay, SPCOutlookGeoJSON } from '@/lib/services/spc-outlook-service'
import type { AlertCoverage } from '@/lib/warnings/coverage-status'

type OutlookApi = SPCOutlookGeoJSON & { forecast: SPCForecast; noRiskLabel: string | null }
type Summary = { forecast: SPCForecast; national: string; local: string | null }

export function nationalCategory(data: SPCOutlookGeoJSON & { noRiskLabel?: string | null }): string | null {
  let highest: string | null = null
  for (const feature of data.features ?? []) {
    const code = feature?.properties?.LABEL
    if (!Object.hasOwn(RISK_ORDER, code)) return null
    if (!highest || RISK_ORDER[code] > RISK_ORDER[highest]) highest = code
  }
  return highest ? RISK_LABELS[highest] : data.noRiskLabel || null
}

function pinCategory(data: OutlookApi, pin: ActivePin, coverage: AlertCoverage): string {
  if (!isInConus(pin.lat, pin.lon) || coverage === 'outside-nws' ||
    (pin.country && pin.country !== 'US' && pin.country !== 'XX')) return 'Outside SPC coverage'
  // The CONUS bounding box alone includes parts of Canada, Mexico and the ocean.
  if (pin.country !== 'US' && coverage !== 'supported') {
    return coverage === 'loading' ? 'Checking coverage…' : 'Coverage unverified'
  }
  return getHighestSpcRiskAtPoint(data, pin.lat, pin.lon)?.label ?? 'No outlined risk at this pin'
}

export function summarizeOutlook(data: OutlookApi, day: SPCOutlookDay, pin: ActivePin | null,
  coverage: AlertCoverage, now: number): Summary | null {
  const period = data?.forecast
  if (period?.version !== 1 || period.provider !== 'SPC' || period.scope !== 'CONUS' ||
    !period.complete || period.day !== day || !Array.isArray(data.features) ||
    !(Date.parse(period.issued) <= now && now < Date.parse(period.displayUntil) &&
      Date.parse(period.valid) < Date.parse(period.expires) && now < Date.parse(period.expires))) return null
  const national = nationalCategory(data)
  if (!national) return null
  return { forecast: period, national, local: pin ? pinCategory(data, pin, coverage) : null }
}

export function useSPCOutlook(day: SPCOutlookDay, pin: ActivePin | null, coverage: AlertCoverage): {
  summary: Summary | null; loading: boolean; retry: () => void
} {
  const url = `/api/weather/spc-outlook?day=${day}&type=cat`
  const { data, error, isLoading, refresh } = useRemoteData<OutlookApi>({
    key: url,
    refreshMs: 10 * 60_000,
    keepPreviousData: true,
    clearDataOnError: true,
    fetcher: async signal => {
      // Let Strict Mode clean up its first mount before fetchWithTimeout
      // checks the abort signal and starts a provider request.
      await Promise.resolve()
      const res = await fetchWithTimeout(url, { signal, timeoutMs: 15_000, maxRetries: 0 })
      if (!res.ok) throw new Error('Outlook unavailable')
      const result = await res.json() as OutlookApi
      if (!result?.forecast || !Array.isArray(result.features)) throw new Error('Invalid forecast response')
      return result
    },
  })
  // The provider can roll over between polls. Hide the previous day even if
  // the next request stalls or its result hasn't made it through the CDN.
  const deadline = Date.parse(data?.forecast?.displayUntil ?? '')
  const current = deadline > Date.now()
  useEffect(() => {
    if (!current) return
    const timer = setTimeout(refresh, Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [deadline, current, refresh])
  const summary = useMemo(() => data && current
    ? summarizeOutlook(data, day, pin, coverage, Date.now()) : null, [data, current, day, pin, coverage])
  return { summary, loading: !summary && (isLoading || (!data && !error)), retry: refresh }
}
