'use client'

import Link from 'next/link'
import type { useRadarObservation } from '@/hooks/useRadarObservation'
import type { useRadarFlashes } from '@/hooks/useRadarFlashes'
import { FLASH_BANDS } from '@/lib/radar/flashes'
import type { useRadarMeasure } from '@/hooks/useRadarMeasure'
import { useRef } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Dialog, DialogPortal, DialogOverlay, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { RAINVIEWER_LEGEND } from '@/components/radar-v2/radar-constants'
import type { ReactNode } from 'react'
import { serializeRadarUrlParams, type RadarShareLayerState, type RadarTilePreferences } from '@/lib/radar/radar-url-state'

interface RadarLayerSheetProps {
  open: boolean
  layersButtonRef?: React.RefObject<HTMLButtonElement | null>
  rainfallLink?: string
  observations?: ReturnType<typeof useRadarObservation | typeof useRadarFlashes>[]
  national?: boolean
  onNavigate?: () => void
  measure?: ReturnType<typeof useRadarMeasure>
  geography?: { fallback: boolean; countyError: boolean; backgroundError?: boolean }
  onShowArea?: (area: 'local' | 'regional' | 'national') => void
  mobileControls?: ReactNode
  layers: RadarShareLayerState
  tilePreferences: RadarTilePreferences
  opacity: number
  isForecastFrame?: boolean
  hasForecastFrames?: boolean
  alertCount: number
  spcCount: number
  stormReportCount: number
  onClose: () => void
  onLayersChange: (layers: RadarShareLayerState) => void
  onTilePreferencesChange: (preferences: RadarTilePreferences) => void
  onOpacityChange: (opacity: number) => void
}

export function RadarLayerSheet({
  open,
  layersButtonRef,
  geography,
  national,
  observations,
  rainfallLink,
  onNavigate,
  measure,
  onShowArea,
  mobileControls,
  layers,
  tilePreferences,
  opacity,
  isForecastFrame = false,
  hasForecastFrames = false,
  alertCount,
  spcCount,
  stormReportCount,
  onClose,
  onLayersChange,
  onTilePreferencesChange,
  onOpacityChange,
}: RadarLayerSheetProps): React.JSX.Element | null {
  const unavailable = geography?.fallback || tilePreferences.detail === false || process.env.NEXT_PUBLIC_RADAR_VECTOR_MAP === '0'
  const openerRef = useRef<HTMLElement | null>(null)
  if (!open) return null
  const overviewParams = serializeRadarUrlParams({
    layers, tilePreferences, preserveLayers: true, frameIndex: 0, frameCount: 0, zoom: null,
  })
  overviewParams.set('overview', 'us')

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <DialogPortal>
        <DialogOverlay className="z-[2999] bg-black/50" />
        <DialogPrimitive.Content
          onOpenAutoFocus={() => {
            openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          }}
          onCloseAutoFocus={(event) => {
            // Changing backgrounds can remount the desktop preset bar in the other map.
            const opener = openerRef.current?.isConnected ? openerRef.current : layersButtonRef?.current
            if (opener) {
              event.preventDefault()
              opener.focus()
            }
          }}
          className="fixed inset-x-0 bottom-0 z-[3000] mx-auto max-h-[85dvh] max-w-2xl overflow-y-auto overscroll-contain rounded-t-2xl border border-[var(--border-subtle)] bg-[var(--bg-elev)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-[var(--text)] shadow-2xl focus:outline-none"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <DialogTitle className="text-base font-semibold">
              <span className="sm:hidden">Radar controls</span>
              <span className="hidden sm:inline">Layers</span>
            </DialogTitle>
            <DialogPrimitive.Close className="min-h-11 rounded-lg border border-[var(--border-subtle)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              Close
            </DialogPrimitive.Close>
          </div>
          <DialogDescription className="sr-only">
            {hasForecastFrames
              ? 'Adjust radar layers and display preferences for past observations and CONUS future radar.'
              : 'Adjust radar layers and display preferences. Radar shows past observations, not predicted arrival times.'}
          </DialogDescription>
          {mobileControls ? <div className="mb-4 space-y-3 border-b border-[var(--border-subtle)] pb-4 sm:hidden">{mobileControls}</div> : null}
          <div className="space-y-4">
            {onShowArea && !national && (
              <section aria-label="Center on selected location" className="grid grid-cols-2 gap-2">
                <button type="button" className="min-h-11 rounded-lg border border-[var(--border-subtle)] text-sm" onClick={() => onShowArea('local')}>Local view</button>
                <button type="button" className="min-h-11 rounded-lg border border-[var(--border-subtle)] text-sm" onClick={() => onShowArea('regional')}>Regional view</button>
              </section>
            )}
            {observations && (
              <section className="space-y-2 text-sm">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Observed weather · contiguous US pilot</h3>
                {observations.map(item => {
                  const lightning = item.kind === 'lightning'
                  const flashes = item.kind === 'flashes'
                  const title = flashes ? 'Lightning flashes' : lightning ? 'Lightning density' : 'GOES infrared'
                  return <div key={item.kind} className="rounded-lg bg-[var(--bg)] px-3">
                    <label className="flex min-h-11 items-center justify-between gap-3">
                      {title}
                      <input type="checkbox" className="h-5 w-5 accent-primary" checked={item.enabled} onChange={event => item.setEnabled(event.target.checked)} />
                    </label>
                    {item.enabled && <div className="space-y-1 pb-3 text-xs">
                      <p>{flashes ? 'NOAA GOES-19 GLM' : 'NOAA nowCOAST'} · {item.message}</p>
                      {flashes ? <>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 py-1" aria-label="Flash age at radar time">
                          {FLASH_BANDS.map(band => <span key={band.label} className="inline-flex items-center gap-1">
                            <span className="inline-block rounded-full border border-black" style={{
                              background: band.color, width: 2 * band.radius + 4, height: 2 * band.radius + 4,
                            }} />{band.label}
                          </span>)}
                        </div>
                        <p>Age at radar time, based on each flash’s last event. Satellite detections include in-cloud lightning.
                          Positions are approximate. Nearby dots merge at low zoom. Scans can lag or miss flashes.
                          An empty map does not mean it’s safe.</p>
                      </> : <p>{lightning
                        ? 'Vaisala NLDN/GLD360 · Each cell covers 8 km and totals activity over the 15 minutes ending at the time shown. Blank areas may lack coverage.'
                        : 'Day and night cloud temperatures. Scans up to 10 minutes before the radar frame.'}</p>}
                      <label className="flex items-center gap-3">Opacity {Math.round(item.opacity * 100)}%
                        <input aria-label={title + ' opacity'} type="range" className="h-8 flex-1 accent-primary" min={0.1} max={1} step={0.05}
                          value={item.opacity} onChange={event => item.setOpacity(Number(event.target.value))} />
                      </label>
                      {item.legend && <a href={item.legend} target="_blank" rel="noreferrer" className="underline">NOAA color legend</a>}
                    </div>}
                  </div>
                })}
                {rainfallLink && <Link href={rainfallLink} onNavigate={onNavigate} className="inline-flex min-h-10 items-center underline">Five-day excessive rainfall outlook</Link>}
              </section>
            )}
            {measure && (
              <section className="space-y-2 text-sm" aria-label="Distance tools">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {national ? <button type="button" className="underline" onClick={() => { onShowArea?.('national'); onClose() }}>Reset US view</button>
                    : <Link href={'/radar?' + overviewParams} onNavigate={onNavigate} className="underline">US overview</Link>}
                  <button type="button" className="min-h-11 rounded border px-3" onClick={() => { measure.start(); onClose() }}>Measure distance</button>
                  <label>Range rings
                    <select className="ml-2 min-h-10 rounded bg-[var(--bg)] px-2" value={measure.spacing}
                      disabled={!measure.hasAnchor} onChange={event => measure.setSpacing(Number(event.target.value))}>
                      <option value="0">Off</option>
                      {[5, 10, 25, 50, 100].map(n => <option key={n} value={n}>{n} {measure.unit}</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-xs text-[var(--text-muted)]">Rings start at your first measurement point or selected place. Distance alone cannot predict arrival time.</p>
              </section>
            )}
            {geography && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Map details</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {process.env.NEXT_PUBLIC_RADAR_VECTOR_MAP !== '0' && (
                    <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm">
                      Detailed cities &amp; highways
                      <input type="checkbox" className="h-5 w-5 accent-primary" checked={tilePreferences.detail !== false}
                        onChange={event => onTilePreferencesChange({ ...tilePreferences, detail: event.target.checked })} />
                    </label>
                  )}
                  <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm">
                    US county lines &amp; names
                    <input type="checkbox" className="h-5 w-5 accent-primary" checked={tilePreferences.counties !== false}
                      onChange={event => onTilePreferencesChange({ ...tilePreferences, counties: event.target.checked })} />
                  </label>
                </div>
                <fieldset disabled={unavailable} className="mt-3 space-y-2 disabled:opacity-60">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <label>Background
                      <select className="ml-2 min-h-10 rounded bg-[var(--bg)] px-2" value={tilePreferences.basemap ?? 'light'}
                        onChange={event => onTilePreferencesChange({ ...tilePreferences, basemap: event.target.value as RadarTilePreferences['basemap'] })}>
                        <option value="light">Light</option>
                        <option value="dark">Dark</option>
                        <option value="satellite">Satellite · static</option>
                        <option value="terrain">Terrain</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2">State borders
                      <input type="checkbox" className="h-5 w-5 accent-primary" checked={tilePreferences.states !== false}
                        onChange={event => onTilePreferencesChange({ ...tilePreferences, states: event.target.checked })} />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {(['density', 'size', 'outline'] as const).map(key => (
                      <label key={key}>Label {key}
                        <select className="block min-h-10 w-full rounded bg-[var(--bg)] px-1 text-sm"
                          value={tilePreferences[key] ?? 0} onChange={event => onTilePreferencesChange({ ...tilePreferences, [key]: Number(event.target.value) })}>
                          <option value="-1">{{ density: 'Sparse', size: 'Small', outline: 'Thin' }[key]}</option>
                          <option value="0">Default</option>
                          <option value="1">{{ density: 'Dense', size: 'Large', outline: 'Bold' }[key]}</option>
                        </select>
                      </label>
                    ))}
                  </div>
                  <button type="button" className="min-h-9 text-sm underline"
                    onClick={() => onTilePreferencesChange({ ...tilePreferences, density: 0, size: 0, outline: 0 })}>Reset labels</button>
                </fieldset>
                {unavailable && <p className="text-xs">Background, state borders and labels require the detailed map.</p>}
                {geography.backgroundError && <p role="status" className="text-sm">Background unavailable. Showing the light map.</p>}
                {geography.fallback && <p role="status" className="mt-2 text-sm">Detailed map unavailable. Showing the standard map.</p>}
                {geography.countyError && <p role="status" className="mt-2 text-sm">Some county boundaries are unavailable.</p>}
                <p className="mt-2 text-xs text-[var(--text-muted)]">Zoom in for county detail. Closer zoom enlarges weather pixels without adding radar measurements. Boundaries are geographic references.</p>
              </section>
            )}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Radar</h3>
              <p className="mb-3 text-sm text-[var(--text-muted)]">
                {hasForecastFrames
                  ? 'Observed precipitation comes from RainViewer (~2h history). CONUS future frames (+3h) show NOAA HRRR simulated reflectivity via IEM.'
                  : 'Global composite precipitation from RainViewer. Updates every few minutes with roughly two hours of history. These are past observations, not a forecast or a rain arrival estimate.'}
              </p>
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
                <span>Precipitation</span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={layers.precipitation}
                  onChange={(event) => onLayersChange({ ...layers, precipitation: event.target.checked })}
                />
              </label>
              <div className="mt-3">
                <div className="mb-1 text-xs text-[var(--text-muted)]">Opacity {Math.round(opacity * 100)}%</div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.01}
                  value={opacity}
                  onChange={(event) => onOpacityChange(Number.parseFloat(event.target.value))}
                  className="h-8 w-full accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  aria-label="Radar opacity"
                />
              </div>
            </section>

            <section className="grid gap-2 sm:grid-cols-2">
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
                <span>Smooth radar</span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={tilePreferences.smooth}
                  onChange={(event) => onTilePreferencesChange({ ...tilePreferences, smooth: event.target.checked })}
                />
              </label>
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
                <span>Snow colors</span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={tilePreferences.snow}
                  onChange={(event) => onTilePreferencesChange({ ...tilePreferences, snow: event.target.checked })}
                />
              </label>
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] sm:col-span-2">
                <span>Coverage mask</span>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={tilePreferences.coverage}
                  onChange={(event) => onTilePreferencesChange({ ...tilePreferences, coverage: event.target.checked })}
                />
              </label>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Severe overlays</h3>
              <div className="space-y-2">
                <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
                  <span>{national ? 'US NWS Alerts' : 'NWS Alerts at location'} ({alertCount})</span>
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    checked={layers.alerts}
                    onChange={(event) => onLayersChange({ ...layers, alerts: event.target.checked })}
                  />
                </label>
                <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
                  <span>SPC Outlook ({spcCount})</span>
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    checked={layers.spc}
                    onChange={(event) => onLayersChange({ ...layers, spc: event.target.checked })}
                  />
                </label>
                <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]">
                  <span>Storm Reports ({stormReportCount})</span>
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    checked={layers.stormReports}
                    onChange={(event) => onLayersChange({ ...layers, stormReports: event.target.checked })}
                  />
                </label>
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {isForecastFrame ? 'Future radar palette (NOAA HRRR)' : 'Universal Blue rain legend'}
              </h3>
              {isForecastFrame ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Future HRRR frames use NOAA/IEM simulated reflectivity colors rather than RainViewer Universal Blue. Switch back to an observed frame to read the Universal Blue dBZ scale.
                </p>
              ) : (
                <>
                  {tilePreferences.snow ? (
                    <p className="mb-2 text-xs text-[var(--text-muted)]">
                      Snow uses a separate RainViewer color scale.
                    </p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {RAINVIEWER_LEGEND.map((item) => (
                      <div key={item.value} className="flex items-center gap-2 rounded-lg bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)]">
                        <span className="h-3 w-6 rounded-sm border border-[var(--border-subtle)]" style={{ backgroundColor: item.color }} />
                        <span>{item.label}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
