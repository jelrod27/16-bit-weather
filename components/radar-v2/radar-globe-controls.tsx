'use client'

import { useEffect, useState } from 'react'
import { Earth, LocateFixed, Map as MapIcon, Maximize2, Minimize2, Minus, Plus } from 'lucide-react'
import { HAS_CARTO_KEY } from './radar-constants'
import type { RadarGlobeState } from '@/hooks/useRadarGlobe'

interface RadarGlobeControlsProps {
  globe: RadarGlobeState
  national?: boolean
  onReset: () => void
}

const buttonClass = 'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50'

function GlobeViewToggle(): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [expanded])
  const label = expanded ? 'Show map controls' : 'Expand radar view'
  const Icon = expanded ? Minimize2 : Maximize2
  return (
    <button
      type="button" data-expand-globe={expanded}
      aria-label={label} title={label} onClick={() => setExpanded(!expanded)}
      className="absolute bottom-[calc(1.75rem+env(safe-area-inset-bottom))] right-3 z-[2501] grid size-11 place-items-center rounded-full bg-[var(--bg-elev)] text-[var(--text)] shadow-lg focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Icon size={18} aria-hidden />
    </button>
  )
}

export function RadarGlobeControls({ globe, national, onReset }: RadarGlobeControlsProps): React.JSX.Element {
  const { active, renderer, failed } = globe
  const resetLabel = national ? 'Reset US view' : 'Return to selected location'
  return (
    <>
      {active && <GlobeViewToggle />}
      {active && (
        <div className="absolute inset-0 z-[100] overflow-hidden bg-[#02050b]">
          <div
            ref={globe.container}
            className="h-full w-full [&_canvas]:drop-shadow-[0_0_52px_#81b6ff]"
            style={{
              backgroundImage: [
                'radial-gradient(1px at 19px 43px, #98c9ff88, transparent)',
                'radial-gradient(1.3px at 82px 7px, #fff9, transparent)',
                'radial-gradient(1px at 22px 86px, #b9d9ff66, transparent)',
              ].join(','),
              backgroundSize: '113px 131px, 197px 157px, 73px 97px',
            }}
          />
          <div className="absolute bottom-[max(0.125rem,env(safe-area-inset-bottom))] right-1 rounded bg-white/85 px-1 text-right text-[10px] text-slate-800">
            {globe.vectorMap && <>
              <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>
              {' © '}<a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>{' '}
            </>}
            {HAS_CARTO_KEY && <a className="mr-1 underline" href="https://carto.com/attributions" target="_blank" rel="noreferrer">© CARTO</a>}
            <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
          </div>
        </div>
      )}
      <div data-globe-controls className={active
        ? 'absolute right-3 top-[calc(var(--radar-header,5rem)+0.75rem)] z-[1800] flex flex-col items-end gap-2'
        : 'absolute left-3 min-[1184px]:left-[68px] top-[calc(var(--radar-header,5rem)+0.5rem)] z-[1800] flex flex-col items-start gap-2'}>
        <div role="group" aria-label="Radar map view" className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elev)] p-0.5 text-[var(--text)] shadow-lg">
          {active ? (
            <>
              <button className={buttonClass} type="button" onClick={onReset} aria-label={resetLabel} title={resetLabel}>
                <LocateFixed size={18} aria-hidden />
              </button>
              <button className={buttonClass} type="button" disabled={!renderer} onClick={renderer?.zoomIn} aria-label="Zoom in">
                <Plus size={18} aria-hidden />
              </button>
              <button className={buttonClass} type="button" disabled={!renderer} onClick={renderer?.zoomOut} aria-label="Zoom out">
                <Minus size={18} aria-hidden />
              </button>
              <button className={buttonClass} type="button" onClick={globe.classic}>
                <MapIcon size={16} aria-hidden /> Classic map
              </button>
            </>
          ) : (
            <button className={buttonClass} type="button" onClick={globe.world}>
              <Earth size={17} aria-hidden /> {failed ? 'Retry globe' : 'World'}
            </button>
          )}
        </div>
        {(failed || (active && !renderer)) && (
          <p role="status" className="rounded-lg bg-[var(--bg-elev)] px-3 py-2 text-xs text-[var(--text)] shadow">
            {failed ? 'Globe unavailable. Showing the classic map.' : 'Loading globe…'}
          </p>
        )}
      </div>
    </>
  )
}
