import Link from 'next/link'
import { ForecastGlyph } from '@/components/weather/forecast-icon'

/** Standalone pages keep their contextual Back action alongside this direct exit. */
export function HomeLink({ compact, onNavigate }: {
  compact?: boolean
  onNavigate?: () => void
}): React.JSX.Element {
  return (
    <Link
      href="/"
      onNavigate={onNavigate}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-3 font-mono text-sm font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <svg aria-hidden="true" width="28" viewBox="0 0 40 34" shapeRendering="crispEdges">
        <ForecastGlyph kind="partly-cloudy" night={false} />
      </svg>
      <span className={compact ? 'sr-only' : undefined}>Home</span>
    </Link>
  )
}
