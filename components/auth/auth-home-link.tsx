import Link from 'next/link'
import { ForecastGlyph } from '@/components/weather/forecast-icon'

export function AuthHomeLink({ children, onNavigate }: {
  children?: React.ReactNode
  onNavigate?: () => void
}): React.JSX.Element {
  return (
    <Link
      href="/"
      onNavigate={onNavigate}
      aria-label="16-Bit Weather home"
      className="mx-auto flex w-fit flex-col items-center gap-1 rounded-md font-mono text-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {children ?? (
        <span className="inline-flex items-center gap-2 text-base font-extrabold">
          <svg aria-hidden="true" width="36" viewBox="0 0 40 34" shapeRendering="crispEdges">
            <ForecastGlyph kind="partly-cloudy" night={false} />
          </svg>
          16-BIT WEATHER
        </span>
      )}
      Home
    </Link>
  )
}
