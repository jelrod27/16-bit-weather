'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import type Map from 'ol/Map'
import MVT from 'ol/format/MVT'
import { fromLonLat } from 'ol/proj'
import TileLayer from 'ol/layer/Tile'
import XYZ from 'ol/source/XYZ'
import VectorTileLayer from 'ol/layer/VectorTile'
import VectorTileSource from 'ol/source/VectorTile'
import { countyOverviewStyle, countyStyle, referenceStyle, stateStyle, terrainStyle } from '@/components/radar-v2/geography-styles'
import { RadarBasemapFormat } from '@/lib/radar/basemap-format'
import { basemapLoader } from '@/lib/radar/basemap-loader'
import { COUNTY_ATTRIBUTION, COUNTY_OVERVIEW, RADAR_MAP, countyTileUrl, planetTemplate } from '@/lib/radar/radar-geography'
import type { RadarTilePreferences } from '@/lib/radar/radar-url-state'

const PLANET = 'https://tiles.openfreemap.org/planet'
const ATTRIBUTION = '<a href="https://openfreemap.org/">OpenFreeMap</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

const BACKGROUNDS = {
  satellite: {
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
    maxZoom: 8, attributions: 'Blue Marble Next Generation · NASA Earth Observatory / GIBS',
  },
  terrain: {
    url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSShadedReliefOnly/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 16, attributions: 'USGS The National Map · 3DEP / EROS GMTED2010',
  },
}

/** Geography stays mounted across playback, palette changes and weather refreshes. */
export function useRadarGeography(
  mapRef: RefObject<Map | null>,
  fullPage: boolean,
  preferences: RadarTilePreferences,
  place?: { latitude: number; longitude: number } | null,
  locationName?: string,
): { fallback: boolean; countyError: boolean; backgroundError?: boolean; vectorTiles?: string } {
  const [vectorTiles, setVectorTiles] = useState<string>()
  const [fallback, setFallback] = useState(false)
  const [countyError, setCountyError] = useState(false)
  const detailed = fullPage && process.env.NEXT_PUBLIC_RADAR_VECTOR_MAP !== '0' && preferences.detail !== false
  const [ready, setReady] = useState(false)
  const [backgroundError, setBackgroundError] = useState(false)
  const options = useRef(preferences)
  const terrainLayer = useRef<VectorTileLayer | null>(null)
  const labelLayer = useRef<VectorTileLayer | null>(null)
  const stateLayer = useRef<VectorTileLayer | null>(null)
  const base = preferences.basemap ?? 'light'
  const latitude = place?.latitude
  const longitude = place?.longitude
  const name = locationName?.split(',')[0].trim().toLowerCase()
  const counties = fullPage && preferences.counties !== false

  useEffect(() => {
    const map = mapRef.current
    if (!map || !counties) return
    const source = new VectorTileSource({
      format: new MVT(), transition: 0, maxZoom: 5, tileUrlFunction: countyTileUrl,
      attributions: COUNTY_ATTRIBUTION,
    })
    // Cache the boundary strokes in tiles across weather frames. Hybrid mode
    // still declutters the text with the other geography labels.
    const layer = new VectorTileLayer({
      source, className: 'radar-counties', minZoom: 7, zIndex: 600, renderMode: 'hybrid',
      declutter: 'geography', style: countyStyle,
    })
    // Use only the simplified outlines at regional scales. The national
    // overview should never need to download every detailed county tile.
    const overview = new VectorTileSource({
      format: new MVT(), transition: 0, maxZoom: 2, attributions: COUNTY_ATTRIBUTION,
      tileUrlFunction: ([z, x, y]) => z === 2 && x < 2 && y < 2
        ? COUNTY_OVERVIEW.replace('{x}', String(x)).replace('{y}', String(y)) : undefined,
    })
    const outlines = new VectorTileLayer({
      source: overview, className: 'radar-county-overview', minZoom: 3.5, maxZoom: 7,
      zIndex: 600, style: countyOverviewStyle,
    })
    // OpenLayers replaces the View when switching projections.
    const fade = () => {
      const zoom = map.getView().getZoom() ?? 0
      outlines.setOpacity(Math.min(0.75, Math.max(0, (zoom - 3.5) * 0.25)))
    }
    fade()
    map.on('moveend', fade)
    const failed = () => setCountyError(true)
    overview.on('tileloaderror', failed)
    map.addLayer(outlines)
    source.on('tileloaderror', failed)
    map.addLayer(layer)
    return () => {
      map.un('moveend', fade)
      overview.un('tileloaderror', failed)
      map.removeLayer(outlines)
      outlines.dispose()
      overview.dispose()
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
    const narrow = (map.getSize()?.[0] ?? 0) < 640
    const source = new VectorTileSource({
      format: new RadarBasemapFormat(),
      tileLoadFunction: narrow ? basemapLoader(controller.signal) : undefined,
      // On narrow maps use the parent vector tiles between whole zooms.
      // Precipitation and county boundaries have their own independent sources.
      zDirection: narrow ? 1 : 0,
      maxZoom: 14, transition: 0, attributions: ATTRIBUTION,
    })
    const terrain = new VectorTileLayer({
      source, className: 'radar-terrain', zIndex: -1, background: RADAR_MAP.land,
      style: (feature, resolution) => terrainStyle(feature, resolution, options.current.basemap),
    })
    const states = new VectorTileLayer({
      source, className: 'radar-states', renderMode: 'hybrid', visible: false, zIndex: 610, style: stateStyle,
    })
    const selected = name && latitude != null && longitude != null
      ? { name, point: fromLonLat([longitude, latitude]) }
      : undefined
    const labels = new VectorTileLayer({
      source, className: 'radar-labels', visible: false, renderMode: 'vector',
      declutter: 'geography', zIndex: 620, style: (feature, resolution) => referenceStyle(feature, resolution, selected, options.current),
    })
    terrainLayer.current = terrain
    labelLayer.current = labels
    stateLayer.current = states
    let pending = 0
    let settled = false
    // Avoid painting a second, short-lived basemap under the vector map on phones.
    // Slow connections still get the raster map while we wait for vector tiles.
    if (narrow) carto.setVisible(false)
    const showRaster = narrow ? window.setTimeout(() => carto.setVisible(true), 1200) : undefined
    const group = map.getLayerGroup()
    let timeout = window.setTimeout(fail, 12000)
    // Keep the index request bounded. Once it resolves, OpenLayers can only
    // start loading tiles while its layer group is visible behind the controls.
    const syncTileTimeout = () => {
      window.clearTimeout(timeout)
      if (group.getVisible()) timeout = window.setTimeout(fail, 12000)
    }
    function stopStartup() {
      group.un('change:visible', syncTileTimeout)
      window.clearTimeout(showRaster)
      window.clearTimeout(timeout)
    }
    function fail() {
      if (controller.signal.aborted) return
      controller.abort()
      stopStartup()
      terrain.setVisible(false)
      labels.setVisible(false)
      states.setVisible(false)
      setReady(false)
      carto?.setVisible(true)
      setFallback(true)
    }
    const started = () => { pending++ }
    const loaded = () => {
      // Swap both halves together so embedded and vector place names never overlap.
      if (--pending > 0 || settled || controller.signal.aborted) return
      settled = true
      stopStartup()
      carto.setVisible(false)
      labels.setVisible(true)
      setReady(true)
    }
    source.on('tileloadstart', started)
    source.on('tileloadend', loaded)
    source.on('tileloaderror', fail)
    async function start() {
      const result = await fetch(PLANET, { signal: controller.signal })
      if (!result.ok) throw new Error('Map index unavailable')
      const template = planetTemplate(await result.json())
      if (controller.signal.aborted) return
      setVectorTiles(template)
      group.on('change:visible', syncTileTimeout)
      if (!group.getVisible()) syncTileTimeout()
      source.setUrl(template)
      map?.addLayer(terrain)
      map?.addLayer(states)
      map?.addLayer(labels)
    }
    void start().catch(fail)
    return () => {
      stopStartup()
      controller.abort()
      source.un('tileloadstart', started)
      source.un('tileloadend', loaded)
      source.un('tileloaderror', fail)
      map.removeLayer(terrain)
      map.removeLayer(labels)
      map.removeLayer(states)
      states.dispose()
      terrainLayer.current = labelLayer.current = stateLayer.current = null
      setVectorTiles(undefined)
      setReady(false)
      labels.dispose()
      terrain.dispose()
      source.dispose()
      carto.setVisible(true)
      setFallback(false)
    }
  }, [mapRef, detailed, latitude, longitude, name])

  useEffect(() => {
    const previous = options.current
    options.current = backgroundError ? { ...preferences, basemap: 'light' } : preferences
    stateLayer.current?.setVisible(ready && preferences.states !== false)
    const style = options.current.basemap
    const terrain = terrainLayer.current
    const background = style === 'dark' ? '#303641' : style === 'satellite' || style === 'terrain' ? undefined : RADAR_MAP.land
    if (terrain && (previous.basemap !== style || terrain.getBackground() !== background)) {
      terrain.setBackground(background)
      terrain.changed()
    }
    if (previous.density !== preferences.density || previous.size !== preferences.size || previous.outline !== preferences.outline) {
      labelLayer.current?.changed()
    }
  }, [preferences, backgroundError, ready, detailed])

  useEffect(() => {
    const map = mapRef.current
    setBackgroundError(false)
    if (!map || !ready || (base !== 'satellite' && base !== 'terrain')) return
    const source = new XYZ({ ...BACKGROUNDS[base], crossOrigin: 'anonymous', transition: 0 })
    const layer = new TileLayer({ source, zIndex: -2, className: 'radar-imagery' })
    const fail = () => {
      layer.setVisible(false)
      setBackgroundError(true)
    }
    const timer = window.setTimeout(fail, 12000)
    source.once('tileloadend', () => window.clearTimeout(timer))
    source.once('tileloaderror', fail)
    map.addLayer(layer)
    return () => {
      window.clearTimeout(timer)
      source.un('tileloaderror', fail)
      map.removeLayer(layer)
      layer.dispose()
      source.dispose()
    }
  }, [base, ready, mapRef])

  // The hidden classic map can time out without loading a tile. The globe
  // uses the same validated URL but loads and monitors its own tiles.
  return { fallback, countyError, backgroundError, vectorTiles: detailed ? vectorTiles : undefined }
}
