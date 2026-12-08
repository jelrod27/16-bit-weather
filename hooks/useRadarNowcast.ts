'use client'

import { useEffect, useState } from 'react'
import { MANIFEST_REFRESH_MS } from '@/components/radar-v2/radar-constants'
import type { RadarNowcastSnapshot } from '@/lib/radar/radar-nowcast'

export interface UseRadarNowcastProps {
  latitude?: number
  longitude?: number
  enabled: boolean
}

export function useRadarNowcast({
  latitude,
  longitude,
  enabled,
}: UseRadarNowcastProps): RadarNowcastSnapshot | null {
  const [nowcast, setNowcast] = useState<RadarNowcastSnapshot | null>(null)

  useEffect(() => {
    if (!enabled || latitude == null || longitude == null) {
      setNowcast(null)
      return
    }

    const controller = new AbortController()
    let refreshTimer: number | null = null
    setNowcast(null)

    async function loadNowcast() {
      try {
        const params = new URLSearchParams({
          lat: String(latitude),
          lon: String(longitude),
        })
        const response = await fetch(`/api/radar/nowcast?${params.toString()}`, {
          signal: controller.signal,
        })
        if (!response.ok) return
        const payload = (await response.json()) as RadarNowcastSnapshot
        if (!controller.signal.aborted && Array.isArray(payload.slots)) {
          setNowcast(payload)
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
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
