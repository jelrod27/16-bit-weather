'use client'

import React from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { ShareButtons } from '@/components/share-buttons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import SPCDay1RiskStrip from '@/components/warnings/spc-day1-strip'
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

const LEVEL_COLORS: Record<string, string> = {
  green: 'text-green-400 border-green-500/40',
  yellow: 'text-yellow-400 border-yellow-500/40',
  orange: 'text-orange-400 border-orange-500/40',
  red: 'text-red-400 border-red-500/40',
}

const LEVEL_BG: Record<string, string> = {
  green: 'bg-green-500/10',
  yellow: 'bg-yellow-500/10',
  orange: 'bg-orange-500/10',
  red: 'bg-red-500/10',
}

const SEVERITY_BADGE: Record<string, string> = {
  Extreme: 'bg-red-500/20 text-red-400 border-red-500/50',
  Severe: 'bg-orange-500/20 text-orange-400 border-orange-500/50',
  Moderate: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/50',
  Minor: 'bg-blue-500/20 text-blue-400 border-blue-500/50',
}

export default function WarningsClient() {
  const desk = useWarningsDesk()
  const {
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
  } = desk
  const returnTo = `/warnings?${new URLSearchParams({ state: stateFilter, event: eventFilter, search, ...(selected ? { alert: selected.id } : {}) })}`

  return (
    <div className="max-w-7xl mx-auto px-4 pt-4 pb-8 space-y-6">
      {/* Heading and tagline are server-rendered by app/warnings/page.tsx so the
          prerendered HTML carries exactly one page-specific H1. */}
      <div className="text-center space-y-2">
        {freshness ? (
          <p className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">
            Feed {freshness === 'fresh' ? 'canonical store' : freshness}
          </p>
        ) : null}
        {pin ? (
          <p data-testid="warning-pin-status" className="text-xs font-mono text-muted-foreground">
            Viewing warnings for: {pin.label} ({pin.lat.toFixed(3)}, {pin.lon.toFixed(3)})
          </p>
        ) : pinResolving && pinLabel ? (
          <p data-testid="warning-pin-status" className="text-xs font-mono text-muted-foreground">
            Resolving pin: {pinLabel}
          </p>
        ) : (
          <p data-testid="warning-pin-status" className="text-xs font-mono text-muted-foreground">
            Set a pin to rank warnings on you. Unknown geometry is never local.
          </p>
        )}
        <WarningPinSearch label={pinLabel} />
        <ShareButtons
          config={{
            title: 'Warning center',
            text: 'Live NWS warnings, outlook context, and storm reports at 16bitweather.co',
            url: 'https://www.16bitweather.co/warnings',
          }}
          className="mt-3 justify-center"
        />
      </div>

      {/* The intensity panel and the severity chips below both land with the
          alert fetch, and together they are ~389px on mobile — the whole desk
          and the SEO copy under it used to jump by that much. Hold their slots
          while the outcome is still unknown, and let them collapse only in the
          rarer case where the feed came back with nothing. */}
      <div
        className={cn(
          (loading || wis) && 'min-h-[238px] md:min-h-[190px]',
        )}
      >
      {wis && (
        <div
          className={cn(
            'border rounded-lg p-6 md:p-8',
            LEVEL_BG[wis.level],
            LEVEL_COLORS[wis.level],
          )}
        >
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="text-center md:text-left space-y-1">
              <p className="text-xs font-mono tracking-widest text-muted-foreground uppercase">
                US nationwide · Weather Intensity Score
              </p>
              <div className="flex items-baseline gap-3">
                <span className="text-6xl md:text-7xl font-extrabold font-mono">{wis.score}</span>
                <span className="text-lg font-mono text-muted-foreground">/ 100</span>
              </div>
              <p className={cn('text-lg font-bold font-mono tracking-wider', LEVEL_COLORS[wis.level])}>
                {wis.label}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="space-y-1">
                <p className="text-2xl font-bold font-mono">{wis.nwsWarnings ?? wis.activeWarnings}</p>
                <p className="text-xs font-mono text-muted-foreground uppercase">NWS warnings</p>
              </div>
              <div className="space-y-1">
                <p className="text-2xl font-bold font-mono">{wis.nwsWatches ?? wis.activeWatches}</p>
                <p className="text-xs font-mono text-muted-foreground uppercase">NWS watches</p>
              </div>
              <div className="space-y-1">
                <p className="text-2xl font-bold font-mono">{wis.nwsAdvisories ?? wis.activeAdvisories}</p>
                <p className="text-xs font-mono text-muted-foreground uppercase">Other products</p>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      <div
        className={cn(
          (loading || Object.keys(severityCounts).length > 0) &&
            'min-h-[80px] md:min-h-[34px]',
        )}
      >
      {Object.keys(severityCounts).length > 0 && (
        <div className="flex flex-wrap gap-3">
          {(['Extreme', 'Severe', 'Moderate', 'Minor'] as const).map((sev) => {
            const count = severityCounts[sev]
            if (!count) return null
            return (
              <span
                key={sev}
                className={cn(
                  'px-3 py-1.5 rounded-full border text-sm font-mono font-bold',
                  SEVERITY_BADGE[sev],
                )}
              >
                {count} {sev.toUpperCase()}
              </span>
            )
          })}
          <span className="px-3 py-1.5 rounded-full border border-border text-sm font-mono text-muted-foreground">
            {alerts.length} TOTAL ALERTS
          </span>
        </div>
      )}
      </div>

      <SPCDay1RiskStrip pin={pin} />

      {tickerAlerts.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-1 border-b border-amber-500/30 bg-amber-500/10">
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-amber-200">
              Live wire
            </span>
          </div>
          <div className="overflow-x-auto whitespace-nowrap py-2 px-2 font-mono text-xs">
            {tickerAlerts.map((a) => (
              <button
                type="button"
                key={a.id}
                onClick={() => setSelectedId(a.id)}
                className="inline-block mr-3 px-2 py-1 rounded border border-border bg-background/80 hover:bg-muted text-left max-w-[280px] truncate"
              >
                <span className="font-bold text-orange-300">{a.event}</span>
                <span className="text-muted-foreground"> — {a.areaDesc}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center justify-end">
        {pin && <span className="text-xs text-muted-foreground">Filters apply to nearby and national alerts only.</span>}
        <select
          aria-label="Filter by warning type"
          data-testid="warning-event-filter"
          className="font-mono text-xs border border-border bg-background rounded-md px-2 py-2"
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
          className="font-mono text-xs border border-border bg-background rounded-md px-2 py-2"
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
          placeholder="Filter by event, area, headline…"
          className="font-mono w-64 max-w-[70vw]"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button type="button" size="sm" variant="outline" className="font-mono" onClick={() => void load()}>
          Refresh now
        </Button>
      </div>

      {error && (
        <p className="text-center text-red-400 font-mono text-sm border border-red-500/40 rounded-lg p-4">
          {error}
        </p>
      )}

      {selected && (
        <div
          ref={detailRef}
          id="warnings-alert-detail"
          className="rounded-lg border border-amber-500/50 bg-card/80 p-4 md:p-6 scroll-mt-24"
        >
          <WarningDetailBody alert={selected} showDetailLink returnTo={returnTo} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-6 min-h-[320px]">
          {loading && (
            <p className="text-muted-foreground font-mono animate-pulse py-8 text-center">Loading…</p>
          )}
          <AlertLane
            title="On you"
            alerts={onYou}
            showCount={pointCoverage === 'supported'}
            selectedId={selected?.id ?? null}
            onSelect={setSelectedId}
            empty={pin
              ? pointCoverage === 'supported' ? 'No current NWS alerts match this location.' : warningCoverageCopy(pointCoverage)
              : 'Set a pin to see warnings covering your location.'}
          />
          {pin && pointCoverage === 'unavailable' && (
            <a className="text-sm underline" href={`https://forecast.weather.gov/MapClick.php?lat=${pin.lat}&lon=${pin.lon}`}>
              Check this location at the National Weather Service
            </a>
          )}
          {!loading && !error && (
            <>
              <AlertLane
                title="Nearby"
                alerts={nearby}
                showCount={pointCoverage === 'supported'}
                selectedId={selected?.id ?? null}
                onSelect={setSelectedId}
                empty={
                  pin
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
                alerts={elsewhere}
                selectedId={selected?.id ?? null}
                onSelect={setSelectedId}
                empty={
                  isFilterPending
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
