'use client'

import { useCallback, useEffect, useState } from 'react'
import { formatCoordinateParam, parseSingleCoordinateParams } from '@/lib/utils/coordinates'
import type { WinterPlace } from '@/lib/winter/types'

export function parseWinterPlace(params: URLSearchParams): WinterPlace | null {
  const coordinates = parseSingleCoordinateParams(params)
  if (!coordinates) return null
  const { lat, lon } = coordinates
  const name = params.get('place')?.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 100)
  return { lat, lon, name: name || `${lat.toFixed(3)}, ${lon.toFixed(3)}` }
}

export function useWinterPlace(): { place: WinterPlace | null; selectPlace: (place: WinterPlace | null) => void; invalidLink: boolean; ready: boolean } {
  const [place, setPlace] = useState<WinterPlace | null>(null)
  const [invalidLink, setInvalidLink] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const restore = (): void => {
      const params = new URLSearchParams(window.location.search)
      const next = parseWinterPlace(params)
      setPlace(next)
      setInvalidLink((params.has('lat') || params.has('lon')) && !next)
      setReady(true)
    }
    restore()
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  const selectPlace = useCallback((next: WinterPlace | null) => {
    setPlace(next)
    setInvalidLink(false)
    const url = new URL(window.location.href)
    for (const key of ['lat', 'lon', 'place']) url.searchParams.delete(key)
    if (next) {
      url.searchParams.set('lat', formatCoordinateParam(next.lat))
      url.searchParams.set('lon', formatCoordinateParam(next.lon))
      url.searchParams.set('place', next.name)
    }
    window.history.replaceState(null, '', url)
  }, [])
  return { place, selectPlace, invalidLink, ready }
}
