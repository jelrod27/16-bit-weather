'use client'

import { useEffect, useState, type RefObject } from 'react'
import type Map from 'ol/Map'
import MVT from 'ol/format/MVT'
import { fromLonLat } from 'ol/proj'
import VectorTileLayer from 'ol/layer/VectorTile'
import VectorTileSource from 'ol/source/VectorTile'
import { countyStyle, referenceStyle, terrainStyle } from '@/components/radar-v2/geography-styles'
import { countyTileUrl, planetTemplate } from '@/lib/radar/radar-geography'
import type { RadarTilePreferences } from '@/lib/radar/radar-url-state'

const PLANET = 'https://tiles.openfreemap.org/planet'
const ATTRIBUTION = '<a href="https://openfreemap.org/">OpenFreeMap</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

/** Geography stays mounted across playback, palette changes and weather refreshes. */
export function useRadarGeography(
  mapRef: RefObject<Map | null>,
  fullPage: boolean,
  preferences: RadarTilePreferences,
  place?: { latitude: number; longitude: number } | null,
  locationName?: string,
): { fallback: boolean; countyError: boolean } {
  const [fallback, setFallback] = useState(false)
  const [countyError, setCountyError] = useState(false)
  const detailed = fullPage && process.env.NEXT_PUBLIC_RADAR_VECTOR_MAP !== '0' && preferences.detail !== false
  const latitude = place?.latitude
  const longitude = place?.longitude
  const name = locationName?.split(',')[0].trim().toLowerCase()
  const counties = fullPage && preferences.counties !== false

  useEffect(() => {
    const map = mapRef.current
    if (!map || !counties) return
    const source = new VectorTileSource({
      format: new MVT(), maxZoom: 5, tileUrlFunction: countyTileUrl,
      attributions: 'Counties: U.S. Census Bureau (2025)',
    })
    const layer = new VectorTileLayer({
      source, className: 'radar-counties', minZoom: 7, zIndex: 600, renderMode: 'vector',
      declutter: 'geography', style: countyStyle,
    })
    const failed = () => setCountyError(true)
    source.on('tileloaderror', failed)
    map.addLayer(layer)
    return () => {
      source.un('tileloaderror', failed)
      map.removeLayer(layer)
      layer.dispose()
      source.dispose()
      setCountyError(false)
    }
  }, [mapRef, counties])

  useEffect(() => {
    const map = mapRef.current
    const carto = map?.getLayers().getArray().find(layer => layer.get('name') === 'carto')
    if (!map || !carto || !detailed) return
    const controller = new AbortController()
    const source = new VectorTileSource({
      format: new MVT({ layers: ['water', 'waterway', 'landcover', 'boundary', 'transportation', 'place', 'transportation_name', 'water_name'] }),
      maxZoom: 14, zDirection: 0, attributions: ATTRIBUTION,
    })
    const terrain = new VectorTileLayer({
      source, className: 'radar-terrain', zIndex: -1, background: '#eeeee6',
      style: terrainStyle,
    })
    const selected = name && latitude != null && longitude != null
      ? { name, point: fromLonLat([longitude, latitude]) }
      : undefined
    const labels = new VectorTileLayer({
      source, className: 'radar-labels', visible: false, renderMode: 'vector',
      declutter: 'geography', zIndex: 620, style: (feature, resolution) => referenceStyle(feature, resolution, selected),
    })
    let pending = 0
    let settled = false
    const timeout = window.setTimeout(fail, 12000)
    function fail() {
      if (controller.signal.aborted) return
      controller.abort()
      window.clearTimeout(timeout)
      terrain.setVisible(false)
      labels.setVisible(false)
      carto?.setVisible(true)
      setFallback(true)
    }
    const started = () => { pending++ }
    const loaded = () => {
      // Swap both halves together so embedded and vector place names never overlap.
      if (--pending > 0 || settled || controller.signal.aborted) return
      settled = true
      window.clearTimeout(timeout)
      carto.setVisible(false)
      labels.setVisible(true)
    }
    source.on('tileloadstart', started)
    source.on('tileloadend', loaded)
    source.on('tileloaderror', fail)
    async function start() {
      const result = await fetch(PLANET, { signal: controller.signal })
      if (!result.ok) throw new Error('Map index unavailable')
      const template = planetTemplate(await result.json())
      if (controller.signal.aborted) return
      source.setUrl(template)
      map?.addLayer(terrain)
      map?.addLayer(labels)
    }
    void start().catch(fail)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
      source.un('tileloadstart', started)
      source.un('tileloadend', loaded)
      source.un('tileloaderror', fail)
      map.removeLayer(terrain)
      map.removeLayer(labels)
      labels.dispose()
      terrain.dispose()
      source.dispose()
      carto.setVisible(true)
      setFallback(false)
    }
  }, [mapRef, detailed, latitude, longitude, name])

  return { fallback, countyError }
}
