'use client'

import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import type { ParsedRadarUrlState, RadarFrame, RadarMetadata, RadarShareLayerState, RadarTilePreferences } from '@/lib/radar'
import { isRadarForecastFrame, mergeRadarUrlParams, parseRadarUrlState, serializeRadarUrlParams } from '@/lib/radar'
import {
  BASE_ANIMATION_INTERVAL_MS,
  LATEST_FRAME_DWELL_MS,
  MAX_FRAME_LOAD_WAIT_MS,
  URL_SYNC_DEBOUNCE_MS,
} from '@/components/radar-v2/radar-constants'

import type { RadarCamera } from '@/lib/radar/radar-camera'

const FRAME_LOAD_POLL_MS = 150

export function useRadarUrlSnapshot(): RefObject<ParsedRadarUrlState> {
  const searchParams = useSearchParams()
  const parsedUrlStateRef = useRef(parseRadarUrlState(searchParams))
  return parsedUrlStateRef
}

export interface UseRadarUrlStateProps {
  isFullPage: boolean
  metadata: RadarMetadata | null
  frames: RadarFrame[]
  activeLayers: RadarShareLayerState
  tilePreferences: RadarTilePreferences
  camera: RadarCamera | null
  shareUrl?: string
  frameIndex: number
  setFrameIndex: (index: number) => void
  isPlaying: boolean
  setIsPlaying: (value: boolean | ((current: boolean) => boolean)) => void
  frameIndexRef: { current: number }
  isFrameLoadingRef?: { current: boolean }
}

export interface UseRadarUrlStateResult {
  shareUrl?: string
  skippedFrame?: number
  suspendUrlSync: () => void
  speed: 0.5 | 1 | 2
  setSpeed: (speed: 0.5 | 1 | 2) => void
  handlePlayPause: () => void
  handleSkipToStart: () => void
  handleSkipToEnd: () => void
  handleFrameChange: (index: number) => void
  handleLiveTap: () => void
}

export function useRadarUrlState({
  isFullPage,
  metadata,
  frames,
  activeLayers,
  tilePreferences,
  camera,
  shareUrl,
  frameIndex,
  setFrameIndex,
  isPlaying,
  setIsPlaying,
  frameIndexRef,
  isFrameLoadingRef,
}: UseRadarUrlStateProps): UseRadarUrlStateResult {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const timerRef = useRef<number | null>(null)
  const urlSyncTimerRef = useRef<number | null>(null)
  const urlSyncSuspendedRef = useRef(false)
  const [skippedFrame, setSkippedFrame] = useState<number>()
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1)
  // Apply the latest speed at frame boundaries without restarting a pending tile wait.
  const stepInterval = useEffectEvent(() => Math.max(200, BASE_ANIMATION_INTERVAL_MS / speed))

  useEffect(() => {
    if (!isPlaying || frames.length <= 1) {
      return
    }

    let cancelled = false
    let frameStarted = performance.now()
    let noticeTimer: number | undefined
    const liveIndex = Math.max(0, frames.length - 1)

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return
      timerRef.current = window.setTimeout(() => {
        if (cancelled) return
        // Autoplay has a shorter budget than the network. A paused frame
        // can still use the full transport retry window.
        const now = performance.now()
        if (isFrameLoadingRef?.current) {
          const remaining = MAX_FRAME_LOAD_WAIT_MS - (now - frameStarted)
          if (remaining > 0) {
            scheduleNext(Math.min(FRAME_LOAD_POLL_MS, Math.ceil(remaining)))
            return
          }
          setSkippedFrame(frameIndexRef.current + 1)
          window.clearTimeout(noticeTimer)
          noticeTimer = window.setTimeout(() => setSkippedFrame(undefined), 2500)
        }
        frameStarted = now
        const nextIndex = frameIndexRef.current >= liveIndex ? 0 : frameIndexRef.current + 1
        frameIndexRef.current = nextIndex
        setFrameIndex(nextIndex)
        scheduleNext(nextIndex >= liveIndex ? LATEST_FRAME_DWELL_MS : stepInterval())
      }, delayMs)
    }

    scheduleNext(frameIndexRef.current >= liveIndex ? LATEST_FRAME_DWELL_MS : stepInterval())

    return () => {
      cancelled = true
      window.clearTimeout(noticeTimer)
      setSkippedFrame(undefined)
      if (timerRef.current != null) window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [frames.length, isPlaying, frameIndexRef, isFrameLoadingRef, setFrameIndex])

  const suspendUrlSync = useCallback(() => {
    // Playback must not replace a pending navigation back with another radar URL.
    urlSyncSuspendedRef.current = true
    if (urlSyncTimerRef.current != null) window.clearTimeout(urlSyncTimerRef.current)
  }, [])

  let latestObservedIndex = Math.max(0, frames.length - 1)
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    if (!isRadarForecastFrame(frames[i])) {
      latestObservedIndex = i
      break
    }
  }
  const syncedFrameIndex = isPlaying ? latestObservedIndex : frameIndex

  // Share buttons reflect a move immediately, even during the URL debounce.
  const radarParams = serializeRadarUrlParams({
    layers: activeLayers,
    preserveLayers: metadata?.coverageRegion === 'us',
    frameIndex: syncedFrameIndex,
    paused: !isPlaying,
    zoom: camera?.zoom ?? null,
    center: camera,
    frameCount: frames.length,
    defaultFrameIndex: latestObservedIndex,
    tilePreferences,
  })
  const shared = shareUrl ? new URL(shareUrl, 'https://www.16bitweather.co') : null
  if (shared && camera) shared.search = mergeRadarUrlParams(shared.searchParams, radarParams).toString()
  const next = mergeRadarUrlParams(new URLSearchParams(searchParams.toString()), radarParams).toString()

  useEffect(() => {
    // Keep the shared center and zoom intact until OpenLayers reports its first view.
    if (!isFullPage || !camera || !metadata || frames.length === 0) return
    if (urlSyncTimerRef.current != null) window.clearTimeout(urlSyncTimerRef.current)
    urlSyncTimerRef.current = window.setTimeout(() => {
      if (urlSyncSuspendedRef.current) return
      const current = searchParams.toString()
      if (next !== current) {
        // Camera and display preferences are entirely client-side. Navigating to
        // the route here can unmount the open control sheet during rapid edits.
        window.history.replaceState(null, '', next ? `${pathname}?${next}` : pathname)
      }
    }, URL_SYNC_DEBOUNCE_MS)

    return () => {
      if (urlSyncTimerRef.current != null) window.clearTimeout(urlSyncTimerRef.current)
    }
  }, [camera, frames.length, isFullPage, metadata, next, pathname, searchParams])

  const handlePlayPause = useCallback(() => {
    const nextPlaying = !isPlaying
    const liveIndex = Math.max(0, frames.length - 1)
    if (nextPlaying && frames.length > 1 && frameIndexRef.current >= liveIndex) {
      frameIndexRef.current = 0
      setFrameIndex(0)
    }
    setIsPlaying(nextPlaying)
  }, [frames.length, frameIndexRef, isPlaying, setFrameIndex, setIsPlaying])

  const handleSkipToStart = useCallback(() => {
    setIsPlaying(false)
    frameIndexRef.current = 0
    setFrameIndex(0)
  }, [frameIndexRef, setIsPlaying, setFrameIndex])

  const handleSkipToEnd = useCallback(() => {
    const liveIndex = Math.max(0, frames.length - 1)
    setIsPlaying(false)
    frameIndexRef.current = liveIndex
    setFrameIndex(liveIndex)
  }, [frameIndexRef, frames.length, setIsPlaying, setFrameIndex])

  const handleFrameChange = useCallback((index: number) => {
    setIsPlaying(false)
    frameIndexRef.current = index
    setFrameIndex(index)
  }, [frameIndexRef, setIsPlaying, setFrameIndex])

  const handleLiveTap = useCallback(() => {
    let latestObservedIndex = Math.max(0, frames.length - 1)
    for (let i = frames.length - 1; i >= 0; i -= 1) {
      if (!isRadarForecastFrame(frames[i])) {
        latestObservedIndex = i
        break
      }
    }
    setIsPlaying(false)
    frameIndexRef.current = latestObservedIndex
    setFrameIndex(latestObservedIndex)
  }, [frameIndexRef, frames, setIsPlaying, setFrameIndex])

  return {
    shareUrl: shared?.href,
    skippedFrame,
    suspendUrlSync,
    speed,
    setSpeed,
    handlePlayPause,
    handleSkipToStart,
    handleSkipToEnd,
    handleFrameChange,
    handleLiveTap,
  }
}
