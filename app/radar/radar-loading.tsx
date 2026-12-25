import { HomeLink } from '@/components/home-link'

export function RadarLoading(): React.JSX.Element {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center text-foreground">
      <p role="status" className="text-xl font-bold" style={{ fontFamily: 'ui-monospace, monospace' }}>Loading weather radar…</p>
      <p className="max-w-sm text-base text-muted-foreground" style={{ fontFamily: 'system-ui, sans-serif' }}>
        Use Latest to see the newest scan. Press Play to follow rain and snow across the map.
      </p>
      <HomeLink />
    </div>
  )
}
