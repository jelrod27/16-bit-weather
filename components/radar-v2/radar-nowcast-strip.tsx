'use client'

import { cn } from '@/lib/utils'
import type { RadarNowcastSnapshot, RadarPrecipIntensity, RadarPrecipKind } from '@/lib/radar/radar-nowcast'

interface RadarNowcastStripProps {
  nowcast: RadarNowcastSnapshot
}

function getBarClass(intensity: RadarPrecipIntensity, kind: RadarPrecipKind): string {
  if (intensity === 'none') return 'h-1.5 bg-[var(--border-subtle)]/70'
  const height = intensity === 'heavy' ? 'h-4' : intensity === 'moderate' ? 'h-3' : 'h-2'
  if (kind === 'snow') return `${height} bg-sky-300`
  if (kind === 'mixed') return `${height} bg-violet-400`
  if (intensity === 'heavy') return `${height} bg-amber-400`
  return `${height} bg-sky-400`
}

export function RadarNowcastStrip({ nowcast }: RadarNowcastStripProps): React.JSX.Element {
  return (
    <div
      data-testid="radar-nowcast-strip"
      className="pointer-events-auto border-t border-[var(--border-subtle)] bg-[var(--bg-elev)]/95 px-3 py-1.5 text-[var(--text)] backdrop-blur-sm"
    >
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              nowcast.isPrecipitatingNow ? 'bg-sky-400' : 'bg-emerald-400',
            )}
          />
          <p className="truncate text-xs font-medium text-[var(--text)]">
            {nowcast.summary}
          </p>
        </div>

        <div
          className="flex shrink-0 items-center gap-1.5"
          aria-label={`Next 2 hours 15-minute precipitation outlook: ${nowcast.summary}`}
        >
          <span className="hidden text-[10px] uppercase tracking-wider text-[var(--text-muted)] sm:inline">
            Now
          </span>
          <div className="flex h-4 items-end gap-0.5" aria-hidden="true">
            {nowcast.slots.map((slot) => (
              <span
                key={slot.timestamp}
                title={`+${slot.offsetMinutes}m: ${slot.intensity}`}
                className={cn(
                  'w-2 rounded-t-[2px] transition-all',
                  getBarClass(slot.intensity, slot.kind),
                )}
              />
            ))}
          </div>
          <span className="hidden text-[10px] uppercase tracking-wider text-[var(--text-muted)] sm:inline">
            +2h
          </span>
        </div>
      </div>
    </div>
  )
}
