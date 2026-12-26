'use client'

import { pointConfirmationKeys, selectActiveAlerts } from '@/lib/warnings/active-alerts'
import type { AlertCoverage } from '@/lib/warnings/coverage-status'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { findAlertByQueryParam } from '@/lib/home/hub-links'
import type { NWSAlertDetail, WISScore } from '@/lib/services/nws-alerts-service'
import type { SpcReport } from '@/lib/services/spc-storm-reports-service'
import type { AlertsFeatureCollection, MapPoint } from '@/components/warnings/warnings-alert-map'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useRemoteData } from '@/hooks/useRemoteData'
import { useActivePinState } from '@/hooks/use-active-pin'
import { filterDeskAlerts, splitLocalWarnings, uniqueAlertStates, type DeskEventFilter } from '@/lib/warnings/local-ranking'

type CommunityReport = {
  id: string
  latitude: number
  longitude: number
  report_type: string
  description: string
}

interface AlertFeed {
  alerts: NWSAlertDetail[]
  wis?: WISScore
  freshness?: string
  coverage?: 'outside-nws'
}

const EMPTY_ALERTS: NWSAlertDetail[] = []
// Allow the upstream 25-second request to finish, but bound a stalled feed.
const DESK_POLLING = { refreshMs: 15_000, pollAfterLoad: true, keepPreviousData: true }
const DESK_REQUEST = { timeoutMs: 30_000, maxRetries: 0 }

function useAlertFeed(url: string | null) {
  const { data, refresh } = useRemoteData({
    key: url,
    ...DESK_POLLING,
    fetcher: async (signal) => {
      try {
        const response = await fetchWithTimeout(url!, { ...DESK_REQUEST, signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Alert request failed')
        const feed = await response.json() as AlertFeed
        if (!Array.isArray(feed.alerts)) throw new Error('Invalid alert feed')
        return { url, feed }
      } catch {
        // Never reuse the previous successful result as a current coverage check.
        return { url, feed: null }
      }
    },
  })
  return { feed: data?.url === url ? data.feed : undefined, refresh }
}

function useReports<T>(url: string) {
  return useRemoteData<T[]>({
    key: url,
    ...DESK_POLLING,
    fetcher: async (signal) => {
      const response = await fetchWithTimeout(url, { ...DESK_REQUEST, signal })
      if (!response.ok) return []
      const data = await response.json()
      return Array.isArray(data.reports) ? data.reports : []
    },
  })
}

export function useWarningsDesk() {
  const searchParams = useSearchParams()
  const alertFromUrl = searchParams.get('alert')
  const { pin, label: pinLabel, isResolving: pinResolving } = useActivePinState()
  const detailRef = useRef<HTMLDivElement | null>(null)
  const initialAlertAppliedRef = useRef(false)
  const initialScrollAppliedRef = useRef(false)
  const national = useAlertFeed('/api/weather/alerts?detail=1')
  const pointUrl = pin ? `/api/weather/alerts?detail=1&point=${encodeURIComponent(`${pin.lat},${pin.lon}`)}` : null
  const point = useAlertFeed(pointUrl)
  const spc = useReports<SpcReport>('/api/weather/storm-reports?days=2')
  const communityFeed = useReports<CommunityReport>('/api/storm-reports')
  const spcReports = spc.error ? null : spc.data
  const community = communityFeed.error ? null : communityFeed.data
  const alerts = national.feed?.alerts ?? EMPTY_ALERTS
  const wis = national.feed?.wis ?? null
  const freshness = national.feed?.freshness ?? null
  const loading = national.feed === undefined
  const error = national.feed === null ? 'Could not load national warnings. Nationwide alert status is unavailable.' : null
  function load(): void {
    national.refresh()
    point.refresh()
    spc.refresh()
    communityFeed.refresh()
  }
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '')
  const [eventFilter, setEventFilter] = useState<DeskEventFilter>(() => {
    const value = searchParams.get('event')
    return value === 'Tornado Warning' || value === 'Severe Thunderstorm Warning' || value === 'Flash Flood Warning' || value === 'other' ? value : 'all'
  })
  const [stateFilter, setStateFilter] = useState(() => searchParams.get('state') ?? '')
  // The pin label is stable while its coordinates are still being resolved.
  const [selection, setSelection] = useState<{ id: string; pinLabel: string } | null>(null)
  const selectedId = selection?.pinLabel === pinLabel ? selection.id : null
  const setSelectedId = useCallback((id: string) => setSelection({ id, pinLabel }), [pinLabel])

  // A point response can contain an area absent from a lagging national snapshot.
  // Resolve revisions before matching, without changing national totals.
  const { records, pointCoverage, keys } = useMemo(() => {
    const feed = point.feed
    if (!feed || feed.coverage === 'outside-nws') {
      const coverage: AlertCoverage = feed === undefined ? 'loading' : feed === null ? 'unavailable' : 'outside-nws'
      return { records: alerts, pointCoverage: coverage }
    }
    try {
      const records = selectActiveAlerts([...feed.alerts, ...alerts])
      const keys = new Set(feed.alerts.flatMap(pointConfirmationKeys))
      return { records, pointCoverage: 'supported' as const, keys }
    } catch {
      return { records: alerts, pointCoverage: 'unavailable' as const }
    }
  }, [alerts, point.feed])

  const stateOptions = useMemo(() => uniqueAlertStates(records), [records])
  const deferredSearch = useDeferredValue(search)
  const deferredEventFilter = useDeferredValue(eventFilter)
  const deferredStateFilter = useDeferredValue(stateFilter)
  const isFilterPending =
    search !== deferredSearch ||
    eventFilter !== deferredEventFilter ||
    stateFilter !== deferredStateFilter

  const lanes = useMemo(
    () => splitLocalWarnings(records, pointCoverage === 'supported' ? pin : null, keys),
    [records, pin, pointCoverage, keys],
  )
  const { onYou } = lanes
  const { nearby, elsewhere, filtered } = useMemo(() => {
    const filters = { query: deferredSearch, event: deferredEventFilter, state: deferredStateFilter }
    const nearby = filterDeskAlerts(lanes.nearby, filters)
    const elsewhere = filterDeskAlerts(lanes.elsewhere, filters)
    return { nearby, elsewhere, filtered: [...lanes.onYou, ...nearby, ...elsewhere] }
  }, [lanes, deferredSearch, deferredEventFilter, deferredStateFilter])

  // Draw and select the same revisions that supplied the warning text.
  const geoJson = useMemo<AlertsFeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: filtered.filter(a => a.geometry).map(({ geometry, ...properties }) => ({
      type: 'Feature', geometry, properties,
    })),
  }), [filtered])

  const tickerAlerts = useMemo(
    () => [...onYou, ...nearby, ...elsewhere].slice(0, 12),
    [onYou, nearby, elsewhere],
  )

  const severityCounts = useMemo(() => {
    return alerts.reduce<Record<string, number>>((acc, a) => {
      acc[a.severity] = (acc[a.severity] ?? 0) + 1
      return acc
    }, {})
  }, [alerts])

  const mapPoints: MapPoint[] = useMemo(() => {
    const pts: MapPoint[] = []
    let i = 0
    for (const r of spcReports ?? []) {
      if (r.lat == null || r.lon == null) continue
      i += 1
      pts.push({
        id: `lsr-${i}-${r.date}-${r.time}`,
        lat: r.lat,
        lon: r.lon,
        label: `${r.category.toUpperCase()} · ${r.size}`,
        sub: `${r.location}, ${r.state} · ${r.date}`,
        kind: 'lsr',
      })
    }
    for (const r of community ?? []) {
      pts.push({
        id: r.id,
        lat: r.latitude,
        lon: r.longitude,
        label: r.report_type.toUpperCase(),
        sub: r.description.slice(0, 80),
        kind: 'community',
      })
    }
    return pts
  }, [spcReports, community])

  const selected = useMemo(
    () => filtered.find((a) => a.id === selectedId) ?? onYou[0] ?? nearby[0] ?? null,
    [filtered, selectedId, onYou, nearby],
  )

  useEffect(() => {
    if (!alertFromUrl || records.length === 0 || initialAlertAppliedRef.current) return
    const matchedId = findAlertByQueryParam(records, alertFromUrl)
    if (matchedId) {
      setSelectedId(matchedId)
      initialAlertAppliedRef.current = true
    }
  }, [alertFromUrl, records, setSelectedId])

  useEffect(() => {
    if (!selected || !initialAlertAppliedRef.current || initialScrollAppliedRef.current) return
    initialScrollAppliedRef.current = true
    detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [selected])

  return {
    pin,
    pinLabel,
    pinResolving,
    pointCoverage,
    alerts,
    wis,
    geoJson,
    loading,
    error,
    freshness,
    search,
    setSearch,
    eventFilter,
    setEventFilter,
    stateFilter,
    setStateFilter,
    isFilterPending,
    stateOptions,
    onYou,
    nearby,
    elsewhere,
    tickerAlerts,
    severityCounts,
    mapPoints,
    selected,
    setSelectedId,
    detailRef,
    load,
  }
}
