'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward, SlidersHorizontal } from 'lucide-react'
import { formatRainViewerHistoryLabel } from '@/lib/radar/rainviewer'
import { cn } from '@/lib/utils'
import { RadarPlaybackSpeed } from '@/components/radar-v2/radar-playback-speed'

interface RadarPlayerDockProps {
  frameIndex: number
  frameCount: number
  observedFrameCount?: number
  latestObservedIndex?: number
  forecastAttribution?: string
  isPlaying: boolean
  isLiveFrame: boolean
  isForecastFrame?: boolean
  isLatestFrameDelayed?: boolean
  hasForecastFrames?: boolean
  isFrameLoading?: boolean
  relativeTime: string
  frameTimeLabel?: string
  frameIsoTime?: string
  speed: 0.5 | 1 | 2
  controlsOpen?: boolean
  onOpenControls?: () => void
  onPlayPause: () => void
  onSkipToStart: () => void
  onSkipToEnd: () => void
  onSpeedChange: (speed: 0.5 | 1 | 2) => void
  onFrameChange: (index: number) => void
  onLiveTap: () => void
}

export function RadarPlayerDock({
  frameIndex,
  frameCount,
  observedFrameCount,
  latestObservedIndex,
  forecastAttribution,
  isPlaying,
  isLiveFrame,
  isForecastFrame = false,
  isLatestFrameDelayed = false,
  hasForecastFrames = false,
  isFrameLoading = false,
  relativeTime,
  frameTimeLabel,
  frameIsoTime,
  speed,
  controlsOpen,
  onOpenControls,
  onPlayPause,
  onSkipToStart,
  onSkipToEnd,
  onSpeedChange,
  onFrameChange,
  onLiveTap,
}: RadarPlayerDockProps): React.JSX.Element {
  const maxIndex = Math.max(0, frameCount - 1)
  const historyLabel = formatRainViewerHistoryLabel(observedFrameCount ?? frameCount)
  const nowMarkerPercent = hasForecastFrames && maxIndex > 0 && latestObservedIndex != null
    ? Math.max(0, Math.min(100, (latestObservedIndex / maxIndex) * 100))
    : null
  const isDelayedLatest = isLiveFrame && isLatestFrameDelayed
  const normalizedRelative = relativeTime.trim().toLowerCase()
  const frameStatusText = isForecastFrame
    ? `Forecast · ${relativeTime}`
    : isDelayedLatest
      ? `Delayed · ${relativeTime}`
      : isLiveFrame && normalizedRelative !== 'latest'
        ? `Latest · ${relativeTime}`
        : relativeTime
  const visibleStatusText = isFrameLoading
    ? `Loading · ${isDelayedLatest ? `Delayed · ${relativeTime}` : relativeTime}`
    : frameStatusText
  const frameDescription = [
    frameTimeLabel,
    isFrameLoading
      ? `Loading · ${isDelayedLatest ? `Delayed · ${relativeTime}` : relativeTime}`
      : isForecastFrame
        ? `Forecast · ${relativeTime}`
        : isDelayedLatest
          ? `Delayed · ${relativeTime}`
          : relativeTime,
  ].filter(Boolean).join(' · ')
  const timelineEndLabel = hasForecastFrames
    ? 'Forecast'
    : isLatestFrameDelayed
      ? 'Latest (delayed)'
      : 'Latest available'
  const [announcement, setAnnouncement] = useState('')
  const prevLoadingRef = useRef(isFrameLoading)
  const prevDelayedRef = useRef(false)

  useEffect(() => {
    const wasLoading = prevLoadingRef.current
    const wasDelayed = prevDelayedRef.current
    prevLoadingRef.current = isFrameLoading
    prevDelayedRef.current = isDelayedLatest

    if (wasLoading && !isFrameLoading) {
      setAnnouncement(
        isDelayedLatest
          ? `Radar frame loaded. Delayed, ${relativeTime}.`
          : 'Radar frame loaded.',
      )
      return
    }
    if (!wasDelayed && isDelayedLatest) {
      setAnnouncement(`Latest radar frame is delayed, ${relativeTime}.`)
    }
  }, [isFrameLoading, isDelayedLatest, relativeTime])

  const iconButtonClass = 'hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--bg-elev)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:inline-flex'

  return (
    <div
      data-testid="radar-player-dock"
      className="pointer-events-auto border-t border-[var(--border-subtle)] bg-[var(--bg-elev)] px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-[var(--text)]"
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1.5 sm:flex-wrap sm:justify-center sm:gap-2">
          <button type="button" onClick={onSkipToStart} className={iconButtonClass} aria-label="Go to start">
            <SkipBack className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onPlayPause}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-3"
          >
            {isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button type="button" onClick={onSkipToEnd} className={iconButtonClass} aria-label={hasForecastFrames ? 'Go to end of forecast' : 'Go to latest frame'} title={hasForecastFrames ? 'End of forecast' : 'Latest observation'}>
            <SkipForward className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="hidden sm:block">
            <RadarPlaybackSpeed speed={speed} onSpeedChange={onSpeedChange} />
          </div>

          <div className="min-w-0 flex-1 text-center leading-tight sm:flex-none sm:px-2">
            {frameTimeLabel ? <time dateTime={frameIsoTime} className="block truncate text-xs font-semibold sm:text-sm">{frameTimeLabel}</time> : null}
            <span
              data-testid="radar-frame-status"
              className={cn(
                'block truncate text-xs',
                isDelayedLatest
                  ? 'font-medium text-amber-600 dark:text-amber-400'
                  : isForecastFrame
                    ? 'font-medium text-primary'
                    : 'text-[var(--text-muted)]',
              )}
            >
              {visibleStatusText}
            </span>
          </div>

          <button
            type="button"
            onClick={onLiveTap}
            title="Latest observation"
            aria-pressed={isLiveFrame}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-2.5',
              isDelayedLatest
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : isLiveFrame
                  ? 'border-primary/40 bg-primary/15 text-primary'
                  : 'border-[var(--border-subtle)] bg-[var(--bg)] text-[var(--text-muted)] hover:bg-[var(--bg-elev)] hover:text-[var(--text)]',
            )}
          >
            Latest
          </button>

          {onOpenControls ? (
            <button
              type="button"
              onClick={onOpenControls}
              aria-haspopup="dialog"
              aria-expanded={controlsOpen}
              className="inline-flex min-h-11 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Controls
            </button>
          ) : null}
        </div>

        <div className="px-1">
          <div className="relative">
            {nowMarkerPercent != null ? (
              <span
                aria-hidden="true"
                data-testid="radar-now-marker"
                style={{ left: `${nowMarkerPercent}%` }}
                className="pointer-events-none absolute top-1 bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-primary/80"
              />
            ) : null}
            <input
              type="range"
              min={0}
              max={maxIndex}
              value={frameIndex}
              onChange={(event) => onFrameChange(Number.parseInt(event.target.value, 10))}
              className="block h-6 w-full cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              aria-label="Radar timeline"
              aria-valuetext={frameDescription}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{historyLabel}</span>
            <span>Frame {frameIndex + 1} / {frameCount}</span>
            <span>{timelineEndLabel}</span>
          </div>
        </div>

        <p className="text-center text-xs leading-relaxed text-[var(--text-muted)]">
          Source:{' '}
          <a href="https://www.rainviewer.com/" className="text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" target="_blank" rel="noreferrer">
            RainViewer
          </a>
          {hasForecastFrames && forecastAttribution ? ` · Future: ${forecastAttribution}` : null}
          {' · '}
          {hasForecastFrames ? 'Past observations and forecast.' : 'Past observations, not a forecast.'}
        </p>
        <span className="sr-only" aria-live="polite" aria-atomic="true" data-testid="radar-live-announcement">
          {announcement}
        </span>
      </div>
    </div>
  )
}
