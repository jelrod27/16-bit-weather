'use client'

import React from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { ShareButtons } from '@/components/share-buttons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ActivityPanel } from '@/components/warnings/activity-panel'
import SPCDay1RiskStrip from '@/components/warnings/spc-day1-strip'
import ThunderstormOutlook from '@/components/warnings/thunderstorm-outlook'
import StormReportForm from '@/components/warnings/storm-report-form'
import { WarningDetailBody } from '@/components/warnings/warning-detail-body'
import { GuestAlertSignup } from '@/components/alerts/guest-alert-signup'
import { PushOptIn } from '@/components/alerts/push-opt-in'
import WarningPinSearch from '@/components/warnings/warning-pin-search'
import { AlertLane } from '@/components/warnings/alert-lane'
import { warningCoverageCopy } from '@/lib/warnings/coverage-status'
import { useWarningsDesk } from '@/hooks/useWarningsDesk'
import type { DeskEventFilter } from '@/lib/warnings/local-ranking'
import { getWarningDetailHref } from '@/lib/warnings/alert-links'

const WarningsAlertMap = dynamic(
  () => import('@/components/warnings/warnings-alert-map'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[320px] items-center justify-center rounded-lg border border-[var(--border,currentColor)] text-sm opacity-70">
        Loading map…
      </div>
    ),
  },
)

export default function WarningsClient({ outlookEnabled }: { outlookEnabled: boolean }) {
  const desk = useWarningsDesk()
  const {
    pin,
    pinLabel,
    pinResolving,
    pointCoverage,
    activity, activityMode, retained, status, scope, scoped, changed, scopeLabel, checkedAt,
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
  } = desk
  React.useEffect(() => {
    if (window.location.hash === '#us-activity' && !new URLSearchParams(window.location.search).has('alert')) {
      document.getElementById('us-activity')?.scrollIntoView()
    }
  }, [])
  const returnTo = `/warnings?${new URLSearchParams({
    state: stateFilter, event: eventFilter, search,
    ...(selected ? { alert: selected.id } : {}),
    ...(scope && activity && !changed ? { scope, snapshot: activity.id } : {}),
  })}`

  function readAlert(id: string) {
    setSelectedId(id)
    requestAnimationFrame(() => detailRef.current?.focus())
  }

  function browse(key: string) {
    const url = new URL(window.location.href)
    url.searchParams.delete('alert')
    if (key && activity) {
      url.searchParams.set('scope', key)
      url.searchParams.set('snapshot', activity.id)
    } else {
      url.searchParams.delete('scope')
      url.searchParams.delete('snapshot')
    }
    url.hash = key ? 'alert-results' : 'us-activity'
    window.history.pushState(null, '', url)
    document.getElementById(url.hash.slice(1))?.focus()
  }
  const grouped = new Map<string, typeof scoped>()
  for (const row of scoped) {
    const group = grouped.get(row.warningEventId) ?? []
    group.push(row)
    grouped.set(row.warningEventId, group)
  }
  return (
    <div className="max-w-6xl mx-auto px-4 pt-4 pb-8 space-y-5">
      <section aria-label="Local warnings" className="rounded-xl border border-border bg-card p-4 md:p-6">
        <div className="grid gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="min-w-0 space-y-3">
            <h2 data-testid="warning-pin-status" className="text-sm font-semibold">
              {pin ? 'Viewing warnings for: ' + pin.label : pinResolving ? 'Locating ' + pinLabel : 'Check a place for warnings'}
            </h2>
            <AlertLane
              title="On you"
              alerts={onYou}
              showCount={pointCoverage === 'supported'}
              selectedId={selected?.id ?? null}
              onSelect={id => {
                if (scope) browse('')
                readAlert(id)
              }}
              empty={pin
                ? pointCoverage === 'supported' ? 'No matching NWS alerts for this pin' + (checkedAt ? ' as of ' + new Date(checkedAt).toUTCString() : '') + '.' : warningCoverageCopy(pointCoverage)
                : pinResolving ? 'Checking the location…' : pinLabel ? 'Could not locate this pin. Try a city and state or ZIP.' : 'Set a pin to see warnings covering your location.'}
            />
            {pin && pointCoverage === 'unavailable' && (
              <a className="text-sm underline" href={`https://forecast.weather.gov/MapClick.php?lat=${pin.lat}&lon=${pin.lon}`}>
                Check this location at the National Weather Service
              </a>
            )}

            {pin && pointCoverage === 'unavailable' && <Button variant="outline" onClick={load}>Retry location check</Button>}
          </div>
          <div className="md:border-l md:border-border md:pl-5">
            <WarningPinSearch label={pinLabel} />
            <p className="mt-2 text-xs text-muted-foreground">Checking a place leaves your saved alerts unchanged.</p>
          </div>
        </div>
      </section>

      {outlookEnabled && <ThunderstormOutlook pin={pin} coverage={pointCoverage} />}

      {activityMode === 'shadow'
        ? <h2 className="scroll-mt-24 text-xl font-bold" id="us-activity" tabIndex={-1}>US alerts</h2>
        : <ActivityPanel activity={activity} status={status} loading={loading} browse={browse} history={activityMode !== 'summary'} />}

      {retained && (
        <p role="status" className="text-sm font-semibold">
          National updates are delayed. Some alerts may have changed or ended. Check the latest
          information at <a className="underline" href="https://www.weather.gov/">weather.gov</a>.
        </p>
      )}

      <div id="alert-results" tabIndex={-1} className="scroll-mt-24">
      {scope ? <div className="flex items-center justify-between gap-4 flex-wrap">
        <h2 className="text-lg font-bold">{loading ? 'Checking national activity…' : changed ? 'National activity has updated. Choose a current headline.' : scopeLabel}</h2>
        <Button variant="outline" onClick={() => browse('')}>Back to US activity</Button>
      </div> : <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:flex md:flex-wrap md:justify-end">
        {pin && <span className="col-span-full text-xs text-muted-foreground">Filters apply to nearby and national alerts only.</span>}
        <select
          aria-label="Filter by warning type"
          data-testid="warning-event-filter"
          className="min-h-11 min-w-0 max-w-full font-mono text-sm border border-border bg-background rounded-md px-2 py-2"
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value as DeskEventFilter)}
        >
          <option value="all">All types</option>
          <option value="Tornado Warning">Tornado Warning</option>
          <option value="Severe Thunderstorm Warning">Severe Thunderstorm Warning</option>
          <option value="Flash Flood Warning">Flash Flood Warning</option>
          <option value="other">Other NWS products</option>
        </select>
        <select
          aria-label="Filter by state"
          data-testid="warning-state-filter"
          className="min-h-11 min-w-0 max-w-full font-mono text-sm border border-border bg-background rounded-md px-2 py-2"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
        >
          <option value="">All states</option>
          {stateOptions.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
        <Input
          placeholder="Filter alerts"
          aria-label="Filter by event, area, or headline"
          className="font-mono min-w-0 w-full md:w-64 max-w-full min-h-11"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button type="button" variant="outline" className="min-h-11 font-mono" onClick={() => void load()}>
          Refresh now
        </Button>
        {(search || stateFilter || eventFilter !== 'all') && <Button variant="outline" className="col-span-full min-h-11" onClick={() => {
          setSearch('')
          setEventFilter('all')
          setStateFilter('')
        }}>Clear filters</Button>}
      </div>

      </>}
      </div>

      {error && (
        <p role="status" className="text-center text-foreground font-mono text-sm border border-border rounded-lg p-4">
          {error}
        </p>
      )}

      {selected && (
        <div
          ref={detailRef}
          tabIndex={-1}
          id="warnings-alert-detail"
          className="rounded-lg border border-amber-500/50 bg-card/80 p-4 md:p-6 scroll-mt-24"
        >
          <WarningDetailBody alert={selected} showDetailLink returnTo={returnTo} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-6 min-w-0 min-h-[320px]">
          {loading && (
            <p className="text-muted-foreground font-mono animate-pulse py-8 text-center">Loading…</p>
          )}
          {scope && !changed && Array.from(grouped, ([id, rows]) => (
            <section className="border-b border-border pb-3" key={id}>
              <h3 className="font-semibold">{rows[0].event}</h3>
              {rows.map(a => <button type="button" className="min-h-11 text-left text-sm text-primary underline block" key={a.id}
                onClick={() => readAlert(a.id)}>{a.areaDesc}</button>)}
            </section>
          ))}
          {!scope && !loading && !error && (
            <>
              <AlertLane
                title="Nearby"
                alerts={nearby}
                showCount={!retained && pointCoverage === 'supported'}
                selectedId={selected?.id ?? null}
                onSelect={readAlert}
                empty={
                  retained ? 'Nearby alert coverage is delayed.' : pin
                    ? pointCoverage === 'supported'
                      ? isFilterPending
                        ? 'Updating filtered alerts…'
                        : 'No other NWS alerts match within about 50 miles.'
                      : warningCoverageCopy(pointCoverage)
                    : 'Set a pin to see nearby warnings.'
                }
              />
              <AlertLane
                title="Elsewhere in the US"
                showCount={!retained}
                alerts={elsewhere}
                selectedId={selected?.id ?? null}
                onSelect={readAlert}
                empty={
                  retained ? 'National alert coverage is delayed.' : isFilterPending
                    ? 'Updating filtered alerts…'
                    : 'No other national alerts match this filter.'
                }
              />
            </>
          )}
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-bold font-mono uppercase">Map</h2>
          <p className="text-xs text-muted-foreground font-mono">
            Polygons: NWS warnings/watches. Blue: SPC storm reports (recent days). Purple: community
            (approved only).
          </p>
          <WarningsAlertMap
            geoJson={geoJson}
            selectedId={selected?.id}
            extraPoints={mapPoints}
            onSelectFeature={(p) => {
              const id = String(p.id ?? '')
              if (id && !p.kind) setSelectedId(id)
            }}
          />
          <div className="flex flex-wrap gap-3 text-xs font-mono">
            <Link
              href={selected ? getWarningDetailHref(selected.id, returnTo) : '/radar'}
              className="underline text-primary"
            >
              {selected ? 'Warning detail' : 'Open radar'}
            </Link>
            <Link href="/radar" className="underline text-primary">
              Radar
            </Link>
            <Link href="/news" className="underline text-primary">
              News
            </Link>
            <Link href="/severe" className="underline text-primary">
              SPC outlooks
            </Link>
          </div>
        </div>
      </div>

      {!outlookEnabled && <SPCDay1RiskStrip pin={pin} coverage={pointCoverage} />}
      <ShareButtons config={{
        title: 'Warning center',
        text: 'Check local NWS warnings and US alert activity',
        url: 'https://www.16bitweather.co/warnings',
      }} className="justify-center" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-xs font-mono text-muted-foreground">
            Prefer the dedicated landing?{' '}
            <Link href="/alerts" className="underline text-primary">
              Open Bitwatch
            </Link>
            .
          </p>
          <GuestAlertSignup pin={pin} />
        </div>
        <PushOptIn />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <StormReportForm initialLat={pin?.lat} initialLon={pin?.lon} />
        <div className="rounded-lg border border-border bg-card/40 p-4 font-mono text-xs text-muted-foreground space-y-2">
          <p>
            <strong className="text-foreground">SPC reports</strong> are official climatological CSVs
            (recent days).
            <strong className="text-foreground"> Community photos</strong> require sign-in, moderation,
            and approval. This is the 16-bit media layer — not a shop, stream, or phone-call product.
          </p>
          <p>
            Map popups show NWS text when you click a polygon. Full products live on{' '}
            <a className="underline text-primary" href="https://alerts.weather.gov" target="_blank" rel="noreferrer">
              alerts.weather.gov
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  )
}
