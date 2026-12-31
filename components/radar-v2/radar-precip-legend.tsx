'use client'

import { RAINVIEWER_LEGEND } from '@/components/radar-v2/radar-constants'

interface RadarPrecipLegendProps {
  snowColorsEnabled: boolean
  globe?: boolean
}

export function RadarPrecipLegend({ snowColorsEnabled, globe }: RadarPrecipLegendProps): React.JSX.Element {
  const scale = (
    <>
      <p className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">
        Rain intensity
      </p>
      <div className="flex flex-col gap-1">
        {RAINVIEWER_LEGEND.map((item) => (
          <div key={item.label} className="flex items-center gap-2 text-xs text-[var(--text)]">
            <span
              className="h-2.5 w-8 rounded-sm border border-white/15"
              style={{ backgroundColor: item.color }}
            />
            <span className="font-medium">{item.label}</span>
            <span className="text-[var(--text-muted)]">{item.value}</span>
          </div>
        ))}
      </div>
      {snowColorsEnabled ? (
        <p className="mt-1.5 max-w-40 text-xs leading-snug text-[var(--text-muted)]">
          Snow uses a separate RainViewer color scale.
        </p>
      ) : null}
    </>
  )

  if (globe) return (
    <details data-testid="radar-precip-legend" data-radar-legend
      className="absolute z-[2400] rounded-3xl bg-[var(--bg-elev)] text-[var(--text)] shadow-lg">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-3xl px-3 text-xs focus-visible:outline-2 focus-visible:outline-primary">
        Rain
        <span className="h-2.5 w-24 rounded-full border border-black/10"
          style={{ backgroundImage: `linear-gradient(to right, ${RAINVIEWER_LEGEND.map(item => item.color).join(',')})` }} />
      </summary>
      <div className="px-3 pb-3">{scale}</div>
    </details>
  )
  return (
    <div data-testid="radar-precip-legend"
      className="pointer-events-none absolute bottom-[14rem] left-3 z-[2400] hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elev)] px-3 py-2 shadow-lg sm:block">
      {scale}
    </div>
  )
}
