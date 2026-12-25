import Link from 'next/link'
import { themeTokens } from '@/lib/theme-tokens'

export function AuthHomeLink({ children, onNavigate }: {
  children?: React.ReactNode
  onNavigate?: () => void
}): React.JSX.Element {
  const theme = themeTokens.auth
  return (
    <Link
      href="/"
      onNavigate={onNavigate}
      aria-label="16-Bit Weather home"
      className="mx-auto flex w-fit flex-col items-center gap-1 rounded-md font-mono text-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {children ?? (
        <span className={`flex h-12 w-12 items-center justify-center rounded-md border-2 text-lg font-bold text-primary-foreground ${theme.accentBg} ${theme.borderColor}`}>
          16
        </span>
      )}
      Home
    </Link>
  )
}
