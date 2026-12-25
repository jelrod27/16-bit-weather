import Link from 'next/link'
import { Home } from 'lucide-react'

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
      <Home className="h-5 w-5" aria-hidden="true" />
      <span className={compact ? 'sr-only' : undefined}>Home</span>
    </Link>
  )
}
