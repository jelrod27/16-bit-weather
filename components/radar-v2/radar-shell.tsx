'use client'

import { useRef } from 'react'
import Link from 'next/link'
import 'ol/ol.css'
import './radar-globe.css'
import { formatLocationTimeWithZone } from '@/lib/format-location-time'
import { cn } from '@/lib/utils'
import { RadarGlobeControls } from '@/components/radar-v2/radar-globe-controls'
import { RadarInspector } from '@/components/radar-v2/radar-inspector'
import { RadarLayerSheet } from '@/components/radar-v2/radar-layer-sheet'
import { RadarNowcastStrip } from '@/components/radar-v2/radar-nowcast-strip'
import { RadarPlayerDock } from '@/components/radar-v2/radar-player-dock'
import { RadarPlaybackSpeed } from '@/components/radar-v2/radar-playback-speed'
import { RadarPrecipLegend } from '@/components/radar-v2/radar-precip-legend'
import { RadarPresetBar } from '@/components/radar-v2/radar-preset-bar'
import { RadarStatusChip } from '@/components/radar-v2/radar-status-chip'
import { RadarTopBar } from '@/components/radar-v2/radar-top-bar'
import { RadarWidgetBadge } from '@/components/radar-v2/radar-widget-badge'
import { useRadarController } from '@/hooks/useRadarController'
import { ShareButtons } from '@/components/share-buttons'

import type { ThemeType } from '@/lib/theme-config'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import type { RadarCoordinates } from '@/hooks/useRadarMapEngine'

interface RadarShellProps {
  national?: boolean
  selectedWarning?: NWSAlertDetail | null
  returnHref?: string
  returnLabel?: string
  learnHref?: string
  latitude?: number
  longitude?: number
  markerLocation?: RadarCoordinates | null
  locationName?: string
  /** IANA timezone so "updated" stamps use the viewed location's clock. */
  timeZone?: string
  theme?: ThemeType
  displayMode?: 'full-page' | 'widget'
  onLocationSearch?: (location: string) => void
  searchError?: string
  shareConfig?: {
    title: string
    text: string
    url: string
  }
}

function RadarShell(props: RadarShellProps): React.JSX.Element {
  const {
    globe,
    mapRef,
    showRadarArea,
    geography,
    measure,
    observations,
    isFullPage,
    isWidget,
    tilePreferences,
    locationName,
    onLocationSearch,
    searchError,
    shareConfig,
    metadata,
    nowcast,
    effectiveTimeZone,
    frames,
    metadataError,
    tileHealth,
    isFrameLoading,
    skippedFrame,
    updatedLabel,
    activeLayers,
    layerSheetOpen,
    setLayerSheetOpen,
    opacity,
    setOpacity,
    setTilePreferences,
    warningMessage,
    alertsGeoJson,
    spcGeoJson,
    stormReports,
    inspector,
    setInspector,
    activePreset,
    frameIndex,
    isPlaying,
    isLiveFrame,
    isForecastFrame,
    isLatestFrameDelayed,
    hasForecastFrames,
    observedFrameCount,
    latestObservedIndex,
    relativeTime,
    speed,
    setSpeed,
    handleLayersChange,
    handlePresetChange,
    suspendUrlSync,
    handlePlayPause,
    handleSkipToStart,
    handleSkipToEnd,
    handleFrameChange,
    handleLiveTap,
  } = useRadarController(props)
  const rainfallLink = props.markerLocation
    ? '/severe?' + new URLSearchParams({ lat: String(props.markerLocation.latitude), lon: String(props.markerLocation.longitude), label: locationName ?? '' }) + '#rainfall'
    : '/severe#rainfall'
  const selectedFrame = frames[frameIndex]
  const resolvedTimeZone = props.timeZone ?? effectiveTimeZone ?? nowcast?.timezone ?? undefined
  const frameTimeLabel = selectedFrame?.isoTime
    ? formatLocationTimeWithZone(selectedFrame.isoTime, resolvedTimeZone)
    : undefined

  const layersButtonRef = useRef<HTMLButtonElement>(null)
  const presets = (
    <div data-radar-presets className="hidden sm:block">
      <RadarPresetBar activePreset={activePreset} onPresetChange={handlePresetChange} layersButtonRef={layersButtonRef} onOpenLayers={() => setLayerSheetOpen(true)} />
    </div>
  )

  return (
    <div
      data-radar-container
      data-radar-v2
      data-radar-globe={globe ? true : undefined}
      data-radar-widget={isWidget ? 'true' : undefined}
      className={cn('relative flex h-full min-h-0 w-full flex-col', isFullPage && 'bg-black')}
    >
      <div className={cn('relative min-h-0 flex-1 h-full', !isFullPage && 'min-h-[280px]')}>
        <div ref={mapRef} inert={!!globe?.interactive} tabIndex={isFullPage ? 0 : undefined} aria-label="Radar map" className={cn('h-full w-full', isFullPage ? 'bg-black' : 'rounded-lg bg-[#e8e4dc]')} />

        {globe && (
          <RadarGlobeControls
            globe={globe}
            national={props.national}
            onReset={() => showRadarArea(props.national ? 'national' : 'local')}
          />
        )}

        {isFullPage && locationName && onLocationSearch && shareConfig ? (
          <RadarTopBar
            onNavigate={suspendUrlSync}
            returnHref={props.returnHref}
            returnLabel={props.returnLabel}
            learnHref={props.learnHref}
            locationName={locationName}
            onSearch={onLocationSearch}
            searchError={searchError}
            shareConfig={shareConfig}
          />
        ) : null}

        {globe && frames.length > 0 && presets}
        {warningMessage && (
          <p role="status" className={cn('pointer-events-none absolute inset-x-3 z-[1900] mx-auto w-fit rounded bg-black/90 px-3 py-1 text-sm text-amber-200',
              globe ? 'top-[calc(var(--radar-header,5rem)+4.5rem)] sm:top-[calc(var(--radar-header,5rem)+8rem)]' : 'top-24')}>
            {warningMessage}
          </p>
        )}

        {isWidget && metadata && frames.length > 0 ? (
          <RadarWidgetBadge updatedLabel={updatedLabel} />
        ) : null}

        {isFullPage && metadata && frames.length > 0 && activeLayers.precipitation && !isForecastFrame ? (
          <RadarPrecipLegend snowColorsEnabled={tilePreferences.snow} globe={!!globe} />
        ) : null}

        {isFullPage && metadata && frames.length > 0 && metadataError ? (
          <RadarStatusChip
            updatedLabel={updatedLabel ?? ''}
          />
        ) : null}

        {activeLayers.precipitation && tileHealth !== 'healthy' ? (
          <div
            data-testid="radar-tile-status"
            role="status"
            aria-live="polite"
            className="absolute inset-x-3 top-[calc(7.5rem+env(safe-area-inset-top))] z-[2000] mx-auto w-fit max-w-[calc(100%-1.5rem)] rounded-lg border border-amber-500/50 bg-[var(--bg-elev)] px-3 py-2 text-sm text-[var(--text)]"
          >
            {tileHealth === 'retrying'
              ? 'Precipitation imagery incomplete. Retrying…'
              : 'Some precipitation imagery is unavailable. Reload to try again.'}
          </div>
        ) : null}

        {metadataError && !metadata ? (
          <div className="absolute inset-0 z-[2100] flex items-center justify-center bg-black/70 p-6 text-center text-white">
            <div>
              <p className="text-lg font-semibold">Radar unavailable</p>
              <p className="mt-2 text-sm text-zinc-300">{metadataError}</p>
            </div>
          </div>
        ) : null}

        {isFullPage ? (
          <RadarLayerSheet
            open={layerSheetOpen}
            layersButtonRef={layersButtonRef}
            geography={geography}
            national={props.national}
            onNavigate={suspendUrlSync}
            measure={measure}
            observations={observations}
            rainfallLink={rainfallLink}
            onShowArea={(area) => { showRadarArea(area); setLayerSheetOpen(false) }}
            mobileControls={(
              <>
                <RadarPresetBar activePreset={activePreset} onPresetChange={handlePresetChange} />
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>Playback speed</span>
                  <RadarPlaybackSpeed speed={speed} onSpeedChange={setSpeed} />
                </div>
                {shareConfig ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>Share this radar</span>
                    <ShareButtons config={shareConfig} className="[&>a]:min-h-11 [&>a]:min-w-11 [&>button]:min-h-11 [&>button]:min-w-11" />
                  </div>
                ) : null}
                {props.learnHref ? <Link href={props.learnHref} onNavigate={suspendUrlSync} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Read this radar</Link> : null}
              </>
            )}
            layers={activeLayers}
            tilePreferences={tilePreferences}
            opacity={opacity}
            isForecastFrame={isForecastFrame}
            hasForecastFrames={hasForecastFrames}
            alertCount={alertsGeoJson?.features?.length ?? 0}
            spcCount={spcGeoJson?.features?.length ?? 0}
            stormReportCount={stormReports.length}
            onClose={() => setLayerSheetOpen(false)}
            onLayersChange={handleLayersChange}
            onTilePreferencesChange={setTilePreferences}
            onOpacityChange={setOpacity}
          />
        ) : null}

        {isFullPage ? (
          <div data-radar-dock className="pointer-events-none absolute inset-x-0 bottom-0 z-[2500] flex flex-col">
            <div aria-live="polite" aria-atomic="true" className="mx-auto">
              {skippedFrame != null && (
                <div className="mb-1 rounded bg-black/85 px-3 py-1 text-xs font-medium text-white">
                  Skipped frame {skippedFrame} · Imagery delayed
                </div>
              )}
            </div>
            {observations?.some(item => item.enabled) && (
              <div role="status" className="mx-auto mb-1 flex flex-wrap justify-center gap-x-3 rounded bg-black/85 px-3 py-1 text-xs text-white">
                {observations.filter(item => item.enabled).map(item => <span key={item.kind}>
                  {item.kind === 'satellite' ? 'GOES IR' : item.kind === 'flashes' ? 'NOAA GLM' : 'Lightning · 15 min'} · {item.message}
                </span>)}
              </div>
            )}
            {measure && (measure.picking || measure.distance || measure.spacing > 0) && (
              <div className="pointer-events-auto mx-auto mb-2 flex flex-wrap items-center justify-center gap-3 rounded-lg bg-black/90 px-3 text-sm text-white">
                <span role="status">{measure.prompt ?? measure.distance ?? 'Range rings'}</span>
                {measure.picking && <button className="min-h-11 underline" onClick={measure.pickCenter}>Use map center</button>}
                <button className="min-h-11 underline" onClick={measure.clear}>{measure.picking ? 'Cancel' : 'Clear'}</button>
              </div>
            )}
            {inspector ? (
              <RadarInspector
                title={inspector.title}
                body={inspector.body}
                link={inspector.link}
                onClose={() => setInspector(null)}
              />
            ) : null}
            {frames.length > 0 ? (
              <>
                {!globe && presets}
                {nowcast ? <RadarNowcastStrip nowcast={nowcast} /> : null}
                <RadarPlayerDock
                  frameIndex={frameIndex}
                  frameCount={frames.length}
                  observedFrameCount={observedFrameCount}
                  latestObservedIndex={latestObservedIndex}
                  forecastAttribution={metadata?.forecastProvider?.attribution}
                  isPlaying={isPlaying}
                  isLiveFrame={isLiveFrame}
                  isForecastFrame={isForecastFrame}
                  isLatestFrameDelayed={isLatestFrameDelayed}
                  hasForecastFrames={hasForecastFrames}
                  isFrameLoading={isFrameLoading}
                  relativeTime={relativeTime}
                  frameTimeLabel={frameTimeLabel}
                  frameIsoTime={selectedFrame?.isoTime}
                  speed={speed}
                  controlsOpen={layerSheetOpen}
                  onOpenControls={() => setLayerSheetOpen(true)}
                  onPlayPause={handlePlayPause}
                  onSkipToStart={handleSkipToStart}
                  onSkipToEnd={handleSkipToEnd}
                  onSpeedChange={setSpeed}
                  onFrameChange={handleFrameChange}
                  onLiveTap={handleLiveTap}
                />
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export default RadarShell
