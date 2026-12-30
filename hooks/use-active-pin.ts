'use client'

import { useEffect, useMemo, useState } from 'react'
import { useLocationContext } from '@/components/location-context'
import { parseCoordinateLabel, parseCoordinatePair } from '@/lib/utils/coordinates'
import { useRemoteData } from '@/hooks/useRemoteData'
import { PIN_CHANGE_EVENT, readPersistedPinLabel } from '@/lib/warnings/persist-pin'

export type ActivePin = {
  lat: number
  lon: number
  label: string
  country?: string
  timezone?: string
}

export type ActivePinState = {
  pin: ActivePin | null
  label: string
  isResolving: boolean
}

type Coords = Omit<ActivePin, 'label'> & { query: string }

const GEOCODE_CACHE_TTL_MS = 60 * 60 * 1000

/**
 * Resolve the current pin from LocationContext or the last displayed city,
 * resolve a numeric pair locally. Only place names need geocoding.
 */
export function useActivePinState(): ActivePinState {
  const { currentLocation, currentPoint, locationInput } = useLocationContext()
  const [storedLabel, setStoredLabel] = useState<string | null>(null)

  useEffect(() => {
    const read = () => setStoredLabel(readPersistedPinLabel())
    read()
    window.addEventListener(PIN_CHANGE_EVENT, read)
    return () => window.removeEventListener(PIN_CHANGE_EVENT, read)
  }, [currentLocation, locationInput])

  const label = (currentLocation || locationInput || storedLabel || '').trim()

  const point = useMemo(() => {
    if (currentLocation?.trim() && currentPoint) {
      const coords = parseCoordinatePair(String(currentPoint.lat), String(currentPoint.lon))
      if (coords) return { ...currentPoint, ...coords }
    }
    return parseCoordinateLabel(label)
  }, [currentLocation, currentPoint, label])
  const query = point === undefined ? label.toLowerCase() : ''
  // During a key change the remote hook still reports the previous load until
  // its effect runs. Treat that render as pending, including after a failed pin.
  const [startedQuery, setStartedQuery] = useState('')
  useEffect(() => { setStartedQuery(query) }, [query])
  const { data: lookup, isLoading } = useRemoteData<Coords | null>({
    key: query ? `geocode:${query}` : null,
    cacheTtlMs: GEOCODE_CACHE_TTL_MS,
    fetcher: async (signal) => {
      const res = await fetch(`/api/weather/geocoding?q=${encodeURIComponent(label)}&limit=1`, {
        signal,
      })
      if (!res.ok) throw new Error(`geocoding failed: ${res.status}`)
      const body = (await res.json()) as
        | Array<Partial<Coords>>
        | Partial<Coords>
      const first = Array.isArray(body) ? body[0] : body
      if (first?.lat == null || first?.lon == null) return null
      return { lat: first.lat, lon: first.lon, country: first.country, timezone: first.timezone, query }
    },
  })

  // A previous result can still be in state until the new lookup starts.
  const geocoded: Omit<ActivePin, 'label'> | null = point === undefined ? (lookup?.query === query ? lookup : null) : point
  const pinState = useMemo<ActivePinState>(() => {
    if (!label) {
      return { pin: null, label: '', isResolving: false }
    }
    if (!geocoded) {
      return { pin: null, label, isResolving: point === undefined && (isLoading || startedQuery !== query) }
    }
    return {
      pin: {
        lat: geocoded.lat, lon: geocoded.lon, label,
        ...(geocoded.country ? { country: geocoded.country } : {}),
        ...(geocoded.timezone ? { timezone: geocoded.timezone } : {}),
      },
      label,
      isResolving: false,
    }
  }, [label, point, geocoded, isLoading, startedQuery, query])

  return pinState
}

export function useActivePin(): ActivePin | null {
  return useActivePinState().pin
}
