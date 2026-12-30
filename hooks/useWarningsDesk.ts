'use client'

import type { AlertCoverage } from '@/lib/warnings/coverage-status'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { findAlertByQueryParam } from '@/lib/home/hub-links'
import { activityStatus, family, isVerifiedEvent, MAX_ALERT_AGE_MS } from '@/lib/warnings/activity'
import type { ActivitySnapshot } from '@/lib/warnings/activity'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import type { SpcReport } from '@/lib/services/spc-storm-reports-service'
import type { AlertsFeatureCollection, MapPoint } from '@/components/warnings/warnings-alert-map'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useRemoteData } from '@/hooks/useRemoteData'
import { useActivePinState } from '@/hooks/use-active-pin'
import { filterDeskAlerts, mergePointWarnings, splitLocalWarnings, uniqueAlertStates, type DeskEventFilter } from '@/lib/warnings/local-ranking'

type CommunityReport = {
  id: string
  latitude: number
  longitude: number
  report_type: string
  description: string
}

interface AlertFeed {
  alerts: NWSAlertDetail[]
  activity?: ActivitySnapshot
  activityMode?: 'shadow' | 'summary' | 'full'
  checkedAt?: string
  freshness?: string
  coverage?: 'outside-nws'
}

const EMPTY_ALERTS: NWSAlertDetail[] = []
// Allow the upstream 25-second request to finish, but bound a stalled feed.
const DESK_POLLING = { refreshMs: 15_000, pollAfterLoad: true, keepPreviousData: true }
const DESK_REQUEST = { timeoutMs: 30_000, maxRetries: 0 }

function useAlertFeed(url: string | null) {
  const { data, refresh, isLoading } = useRemoteData({
    key: url,
    ...DESK_POLLING,
    fetcher: async (signal) => {
      try {
        const response = await fetchWithTimeout(url!, { ...DESK_REQUEST, signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Alert request failed')
        const feed = await response.json() as AlertFeed
        if (!Array.isArray(feed.alerts)) throw new Error('Invalid alert feed')
        return { url, feed, received: Date.now() }
      } catch {
        // Never reuse the previous successful result as a current coverage check.
        return { url, feed: null }
      }
    },
  })
  const [expired, setExpired] = useState<typeof data>(null)
  useEffect(() => {
    if (!data?.feed || data.url !== url) return
    const checked = Date.parse(data.feed.checkedAt ?? '')
    const deadline = Math.min((Number.isFinite(checked) ? Math.min(data.received, checked) : data.received) + MAX_ALERT_AGE_MS, ...data.feed.alerts.flatMap(a =>
      [Date.parse(a.expires), Date.parse(a.ends)].filter(Number.isFinite)))
    const timer = setTimeout(() => {
      setExpired(data)
      if (!isLoading && deadline > data.received) refresh()
    }, Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [data, refresh, isLoading, url])
  return { feed: data?.url !== url ? undefined : data === expired ? null : data.feed, refresh }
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
  const appliedAlertRef = useRef<string | null>(null)
  const pendingFocusRef = useRef<string | null>(null)
  const national = useAlertFeed('/api/weather/alerts?detail=1')
  const pointUrl = pin ? `/api/weather/alerts?detail=1&point=${encodeURIComponent(`${pin.lat},${pin.lon}`)}` : null
  const point = useAlertFeed(pointUrl)
  const spc = useReports<SpcReport>('/api/weather/storm-reports?days=2')
  const communityFeed = useReports<CommunityReport>('/api/storm-reports')
  const spcReports = spc.error ? null : spc.data
  const community = communityFeed.error ? null : communityFeed.data
  const alerts = national.feed?.alerts ?? EMPTY_ALERTS
  const activity = national.feed?.activity
  const status = activityStatus(activity, Date.now())
  const scope = searchParams.get('scope')
  const driver = activity?.drivers.find(d => d.key === scope)
  const changed = !!scope && (status !== 'current' || searchParams.get('snapshot') !== activity?.id ||
    (!driver && scope !== 'marine'))
  const scoped = useMemo(() => {
    if (!scope || changed) return []
    const ids = new Set(driver?.ids)
    return alerts.filter(a => scope === 'marine' ? family(a) === 'Marine' && isVerifiedEvent(a.warningEventId) : ids.has(a.id))
  }, [alerts, scope, changed, driver])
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
  const retained = national.feed?.freshness === 'retained'
  const { records, pointCoverage, keys, current, previous } = useMemo(() => {
    const feed = point.feed
    const nationalOnly = { records: alerts, current: alerts, previous: EMPTY_ALERTS, keys: undefined }
    if (!feed || feed.coverage === 'outside-nws') {
      const coverage: AlertCoverage = feed === undefined ? 'loading' : feed === null ? 'unavailable' : 'outside-nws'
      return { ...nationalOnly, pointCoverage: coverage }
    }
    try {
      return { ...mergePointWarnings(feed.alerts, alerts, pin, retained), pointCoverage: 'supported' as const }
    } catch {
      return { ...nationalOnly, pointCoverage: 'unavailable' as const }
    }
  }, [alerts, point.feed, pin, retained])

  const stateOptions = useMemo(() => uniqueAlertStates(records), [records])
  const deferredSearch = useDeferredValue(search)
  const deferredEventFilter = useDeferredValue(eventFilter)
  const deferredStateFilter = useDeferredValue(stateFilter)
  const isFilterPending =
    search !== deferredSearch ||
    eventFilter !== deferredEventFilter ||
    stateFilter !== deferredStateFilter

  const lanes = useMemo(
    () => {
      const lanes = splitLocalWarnings(current ?? records, pointCoverage === 'supported' ? pin : null, keys)
      if (previous?.length) lanes.elsewhere.push(...previous)
      return lanes
    },
    [current, records, previous, pin, pointCoverage, keys],
  )
  const { onYou } = lanes
  const { nearby, elsewhere, filtered } = useMemo(() => {
    const filters = { query: deferredSearch, event: deferredEventFilter, state: deferredStateFilter }
    const nearby = filterDeskAlerts(lanes.nearby, filters)
    const elsewhere = filterDeskAlerts(lanes.elsewhere, filters)
    return { nearby, elsewhere, filtered: [...lanes.onYou, ...nearby, ...elsewhere] }
  }, [lanes, deferredSearch, deferredEventFilter, deferredStateFilter])

  const displayed = scope ? scoped : filtered

  // Draw and select the same revisions that supplied the warning text.
  const geoJson = useMemo<AlertsFeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: displayed.filter(a => a.geometry).map(({ geometry, ...properties }) => ({
      type: 'Feature', geometry, properties,
    })),
  }), [displayed])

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
    () => scope ? scoped.find(a => a.id === selectedId) ?? null
      : (alertFromUrl ? records : filtered).find((a) => a.id === selectedId) ?? onYou[0] ?? nearby[0] ?? null,
    [scope, scoped, filtered, records, alertFromUrl, selectedId, onYou, nearby],
  )

  // History navigation can change or remove the link without remounting the
  // desk. Apply each link once so polling cannot undo a manual selection.
  useEffect(() => {
    appliedAlertRef.current = null
    pendingFocusRef.current = null
  }, [alertFromUrl])

  useEffect(() => {
    if (!alertFromUrl || appliedAlertRef.current === alertFromUrl) return
    const matchedId = findAlertByQueryParam(scope ? scoped : records, alertFromUrl)
    if (matchedId) {
      appliedAlertRef.current = alertFromUrl
      pendingFocusRef.current = matchedId
      setSelectedId(matchedId)
    }
  }, [alertFromUrl, scope, scoped, records, setSelectedId])

  useEffect(() => {
    if (!selected || selected.id !== pendingFocusRef.current) return
    pendingFocusRef.current = null
    detailRef.current?.focus()
  }, [selected, alertFromUrl])

  return {
    pin,
    pinLabel,
    pinResolving,
    pointCoverage,
    alerts,
    activity,
    activityMode: national.feed?.activityMode,
    retained,
    status,
    scope,
    scoped,
    changed,
    scopeLabel: driver?.label ?? 'Marine alerts',
    checkedAt: point.feed?.checkedAt,
    geoJson,
    loading,
    error,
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
    mapPoints,
    selected,
    setSelectedId,
    detailRef,
    load,
  }
}
