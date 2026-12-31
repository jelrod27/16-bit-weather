'use client'

import { Earth, LocateFixed, Map as MapIcon, Minus, Plus } from 'lucide-react'
import { HAS_CARTO_KEY } from './radar-constants'
import type { RadarGlobeState } from '@/hooks/useRadarGlobe'

interface RadarGlobeControlsProps {
  globe: RadarGlobeState
  national?: boolean
  onReset: () => void
}

const buttonClass = 'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50'

export function RadarGlobeControls({ globe, national, onReset }: RadarGlobeControlsProps): React.JSX.Element {
  const { active, renderer, failed } = globe
  const resetLabel = national ? 'Reset US view' : 'Return to selected location'
  return (
    <>
      {active && (
        <div className="absolute inset-x-0 top-[var(--radar-header,5rem)] bottom-[var(--radar-dock,10rem)] z-[100] bg-[#030b1b]">
          <div
            ref={globe.container}
            className="h-full w-full"
            style={{
              backgroundImage: [
                'radial-gradient(1px at 19px 43px, #98c9ff88, transparent)',
                'radial-gradient(1.3px at 82px 7px, #fff9, transparent)',
                'radial-gradient(1px at 22px 86px, #b9d9ff66, transparent)',
              ].join(','),
              backgroundSize: '113px 131px, 197px 157px, 73px 97px',
            }}
          />
          <div className="absolute bottom-2 right-2 rounded bg-black/75 px-2 py-1 text-[11px] text-white">
            {HAS_CARTO_KEY && <a className="mr-1 underline" href="https://carto.com/attributions" target="_blank" rel="noreferrer">© CARTO</a>}
            <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
          </div>
        </div>
      )}
      <div className="absolute left-3 min-[1184px]:left-[68px] top-[calc(var(--radar-header,5rem)+0.5rem)] z-[1800] flex flex-col items-start gap-2">
        <div role="group" aria-label="Radar map view" className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elev)] p-0.5 text-[var(--text)] shadow-lg">
          {active ? (
            <>
              <button className={buttonClass} type="button" onClick={onReset} aria-label={resetLabel} title={resetLabel}>
                <LocateFixed size={18} aria-hidden />
              </button>
              <button className={buttonClass} type="button" disabled={!renderer} onClick={renderer?.zoomOut} aria-label="Zoom out">
                <Minus size={18} aria-hidden />
              </button>
              <button className={buttonClass} type="button" disabled={!renderer} onClick={renderer?.zoomIn} aria-label="Zoom in">
                <Plus size={18} aria-hidden />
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
