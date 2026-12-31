'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { LoaderCircle, Pause, Play, SkipBack, SkipForward, SlidersHorizontal } from 'lucide-react'
import { formatRainViewerHistoryLabel } from '@/lib/radar/rainviewer'
import { safeStorage } from '@/lib/safe-storage'
import { cn } from '@/lib/utils'
import { RadarPlaybackSpeed } from '@/components/radar-v2/radar-playback-speed'

const PLAY_HINT_KEY = 'radar-play-hint-seen'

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
  const [showPlayHint, setShowPlayHint] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [bufferingFrame, setBufferingFrame] = useState<number>()
  const buffering = bufferingFrame === frameIndex && isFrameLoading && isPlaying
  // Keep normal tile swaps quiet while allowing time to return to the latest observation.
  useEffect(() => {
    if (!isPlaying || !isFrameLoading) return
    const timer = window.setTimeout(() => {
      // Once the waiting notice replaces it, don't replay the prior completion on pause.
      setAnnouncement('')
      setBufferingFrame(frameIndex)
    }, 1200)
    return () => {
      window.clearTimeout(timer)
      setBufferingFrame(undefined)
    }
  }, [isPlaying, isFrameLoading, frameIndex])
  const hintId = useId()
  const canHint = isLiveFrame && !isPlaying && !isLatestFrameDelayed && frameCount > 1

  useEffect(() => {
    if (!canHint || !window.matchMedia?.('(max-width: 639px)').matches || safeStorage.getItem(PLAY_HINT_KEY)) return
    // Wait for the dock to paint before marking the hint as seen.
    const paint = requestAnimationFrame(() => {
      safeStorage.setItem(PLAY_HINT_KEY, '1')
      setShowPlayHint(true)
    })
    const timeout = window.setTimeout(() => setShowPlayHint(false), 7000)
    return () => {
      cancelAnimationFrame(paint)
      window.clearTimeout(timeout)
    }
  }, [canHint])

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
  const loadingLabel = buffering ? 'Buffering' : 'Loading'
  const loadingDetail = isDelayedLatest ? `Delayed · ${relativeTime}` : relativeTime
  const visibleStatusText = isFrameLoading ? `${loadingLabel} · ${loadingDetail}` : frameStatusText
  const frameDescription = [frameTimeLabel, visibleStatusText].filter(Boolean).join(' · ')
  const timelineEndLabel = hasForecastFrames
    ? 'Forecast'
    : isLatestFrameDelayed
      ? 'Latest (delayed)'
      : 'Latest available'
  const hintVisible = showPlayHint && canHint
  const loadingFrameRef = useRef<number | null>(null)
  const prevDelayedRef = useRef(false)

  useEffect(() => {
    // A new index can render before OpenLayers clears the previous source's
    // pending tiles. Only the frame that began loading can finish that load.
    const completed = !isFrameLoading && loadingFrameRef.current === frameIndex
    loadingFrameRef.current = isFrameLoading ? (loadingFrameRef.current ?? frameIndex) : null
    const wasDelayed = prevDelayedRef.current
    prevDelayedRef.current = isDelayedLatest

    if (completed) {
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
  }, [frameIndex, isFrameLoading, isDelayedLatest, relativeTime])

  const iconButtonClass = 'hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--bg-elev)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:inline-flex'

  return (
    <div
      data-testid="radar-player-dock"
      data-radar-player
      onClickCapture={() => setShowPlayHint(false)}
      onChangeCapture={() => setShowPlayHint(false)}
      className="pointer-events-auto border-t border-[var(--border-subtle)] bg-[var(--bg-elev)] px-3 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] text-[var(--text)] sm:pt-2 sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-0.5 sm:gap-2">
        <div data-playback-actions className="flex items-center gap-1.5 sm:flex-wrap sm:justify-center sm:gap-2">
          <button type="button" onClick={onSkipToStart} className={iconButtonClass} aria-label="Go to start">
            <SkipBack className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-radar-play
            onClick={onPlayPause}
            aria-describedby={hintVisible ? hintId : undefined}
            className={cn(
              'inline-flex h-12 min-w-24 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-2 text-base font-bold text-primary-foreground shadow-sm',
              'hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              'motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-[0.97]',
              'max-[390px]:min-w-20 max-[390px]:gap-1 max-[390px]:px-1 max-[390px]:text-sm',
            )}
          >
            {buffering ? <LoaderCircle className="size-5 motion-safe:animate-spin" aria-hidden="true" />
              : isPlaying ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="size-5 fill-current" aria-hidden="true" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button type="button" onClick={onSkipToEnd} className={iconButtonClass} aria-label={hasForecastFrames ? 'Go to end of forecast' : 'Go to latest frame'} title={hasForecastFrames ? 'End of forecast' : 'Latest observation'}>
            <SkipForward className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="hidden sm:block">
            <RadarPlaybackSpeed speed={speed} onSpeedChange={onSpeedChange} />
          </div>

          <div data-playback-clock className="@container flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center text-center tabular-nums sm:w-44 sm:flex-none">
            {frameTimeLabel ? <time dateTime={frameIsoTime} className="text-sm font-bold leading-4">{frameTimeLabel}</time> : null}
            <span
              data-testid="radar-frame-status"
              className={cn(
                'max-w-full rounded-sm px-1 py-0.5 text-[13px] leading-4 text-balance transition-none',
                isFrameLoading
                  ? 'bg-primary/10 font-bold text-[color:var(--text)]'
                  : isDelayedLatest
                    ? 'font-semibold text-amber-800 dark:text-amber-400'
                    : isForecastFrame
                      ? 'font-semibold text-[color:var(--radar-forecast)]'
                      : 'font-medium text-[var(--text-muted)]',
              )}
            >
              {isFrameLoading ? (
                <>
                  {loadingLabel}<span className="@max-[8rem]:sr-only"> · </span>
                  <span className="text-inherit transition-none @max-[8rem]:block">{loadingDetail}</span>
                </>
              ) : frameStatusText}
            </span>
          </div>

          <button
            type="button"
            onClick={onLiveTap}
            title="Latest observation"
            aria-pressed={isLiveFrame}
            className={cn(
              'inline-flex min-h-11 min-w-15 shrink-0 items-center justify-center rounded-lg border px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-2.5',
              isDelayedLatest
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                : isLiveFrame
                  ? 'border-primary/40 bg-primary/15 text-primary'
                  : 'border-[var(--border-subtle)] bg-[var(--bg)] text-[var(--text-muted)] hover:bg-[var(--bg-elev)] hover:text-[var(--text)]',
            )}
          >
            {buffering && !isLiveFrame ? <span className="leading-tight">Back to<br />latest</span> : 'Latest'}
          </button>

          {onOpenControls ? (
            <button
              type="button"
              onClick={onOpenControls}
              aria-haspopup="dialog"
              aria-expanded={controlsOpen}
              className="inline-flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span className="max-[364px]:sr-only">Controls</span>
            </button>
          ) : null}
        </div>

        <div data-playback-track className="px-1">
          <div className="relative">
            <div aria-hidden="true" className="absolute inset-x-2.5 top-1/2 flex h-1.5 -translate-y-1/2">
              <span className="rounded-full bg-primary" style={{ width: `${nowMarkerPercent ?? 100}%` }} />
              {nowMarkerPercent != null ? (
                <>
                  <span
                    data-testid="radar-now-marker"
                    className="absolute -top-1.5 h-[18px] w-0.5 -translate-x-1/2 rounded-full bg-[var(--text)]"
                    style={{ left: `${nowMarkerPercent}%` }}
                  />
                  <span className="radar-forecast-track ml-1 flex-1" />
                </>
              ) : null}
            </div>
            <input
              type="range"
              min={0}
              max={maxIndex}
              value={frameIndex}
              onChange={(event) => onFrameChange(Number.parseInt(event.target.value, 10))}
              className={cn(
                'radar-timeline relative block h-8 w-full cursor-pointer appearance-none bg-transparent text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                isForecastFrame && 'text-[color:var(--radar-forecast)]',
              )}
              aria-label="Radar timeline"
              aria-valuetext={frameDescription}
            />
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-1 text-center text-xs text-[var(--text-muted)] sm:mt-1">
            <span className="font-semibold text-primary">
              {hasForecastFrames ? 'Observed ' : null}<span>{historyLabel}</span>
            </span>
            <span className={hintVisible ? 'max-sm:sr-only' : undefined}>Frame {frameIndex + 1} / {frameCount}</span>
            {hintVisible ? (
              <span id={hintId} className="font-semibold text-[var(--text)] sm:hidden">Tap Play to animate</span>
            ) : null}
            <span className={hasForecastFrames ? 'font-semibold text-[color:var(--radar-forecast)]' : undefined}>
              {timelineEndLabel}
            </span>
          </div>
        </div>

        <p className="text-center text-xs leading-4 text-[var(--text-muted)] sm:leading-relaxed">
          <span className="max-sm:sr-only">Source: </span>
          <a href="https://www.rainviewer.com/" className="text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" target="_blank" rel="noreferrer">
            RainViewer
          </a>
          {hasForecastFrames && forecastAttribution ? ` · Future: ${forecastAttribution}` : null}
          {/* The labeled mobile timeline already distinguishes observations from forecasts. */}
          <span className={hasForecastFrames && forecastAttribution ? 'max-sm:sr-only' : undefined}>
            {' · '}{hasForecastFrames ? 'Past observations and forecast.' : 'Past observations, not a forecast.'}
          </span>
        </p>
        <span className="sr-only" aria-live="polite" aria-atomic="true" data-testid="radar-live-announcement">
          {buffering ? `Waiting for imagery for frame ${frameIndex + 1}.` : announcement}
        </span>
      </div>
    </div>
  )
}
