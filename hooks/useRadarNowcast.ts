'use client'

import { useEffect, useRef, useState } from 'react'
import { MANIFEST_REFRESH_MS } from '@/components/radar-v2/radar-constants'
import type { RadarNowcastSnapshot } from '@/lib/radar/radar-nowcast'

export const MAX_NOWCAST_AGE_MS = 15 * 60 * 1000

export interface UseRadarNowcastProps {
  latitude?: number
  longitude?: number
  enabled: boolean
}

function isSnapshotExpired(snapshot: RadarNowcastSnapshot | null, nowMs = Date.now()): boolean {
  if (!snapshot) return false
  const generatedMs = Date.parse(snapshot.generatedAt)
  if (!Number.isFinite(generatedMs)) return true
  return nowMs - generatedMs >= MAX_NOWCAST_AGE_MS
}

export function useRadarNowcast({
  latitude,
  longitude,
  enabled,
}: UseRadarNowcastProps): RadarNowcastSnapshot | null {
  const [nowcast, setNowcast] = useState<RadarNowcastSnapshot | null>(null)
  const nowcastRef = useRef<RadarNowcastSnapshot | null>(null)
  nowcastRef.current = nowcast

  useEffect(() => {
    if (!enabled || latitude == null || longitude == null) {
      nowcastRef.current = null
      setNowcast(null)
      return
    }

    const controller = new AbortController()
    let refreshTimer: number | null = null
    nowcastRef.current = null
    setNowcast(null)

    const expireIfStale = () => {
      if (isSnapshotExpired(nowcastRef.current)) {
        nowcastRef.current = null
        setNowcast(null)
      }
    }

    async function loadNowcast() {
      try {
        const params = new URLSearchParams({
          lat: String(latitude),
          lon: String(longitude),
        })
        const response = await fetch(`/api/radar/nowcast?${params.toString()}`, {
          signal: controller.signal,
        })
        if (!response.ok) {
          expireIfStale()
          return
        }
        const payload = (await response.json()) as RadarNowcastSnapshot
        if (!controller.signal.aborted && Array.isArray(payload.slots)) {
          nowcastRef.current = payload
          setNowcast(payload)
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
        expireIfStale()
      } finally {
        if (!controller.signal.aborted) {
          refreshTimer = window.setTimeout(() => {
            void loadNowcast()
          }, MANIFEST_REFRESH_MS)
        }
      }
    }

    void loadNowcast()
    return () => {
      if (refreshTimer != null) window.clearTimeout(refreshTimer)
      controller.abort()
    }
  }, [enabled, latitude, longitude])

  return nowcast
}
