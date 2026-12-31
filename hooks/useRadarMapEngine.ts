'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ParsedRadarUrlState } from '@/lib/radar'
import { RADAR_VIEW_MAX_ZOOM, localRadarZoom, type RadarCamera } from '@/lib/radar/radar-camera'
import { DEFAULT_RADAR_ZOOM } from '@/lib/radar'
import { CARTO_VOYAGER_URL, FULL_GLOBE_ZOOM, GLOBE_ZOOM_LIMIT } from '@/components/radar-v2/radar-constants'
import { placeLabel } from '@/components/radar-v2/geography-styles'
import { selectedLocationStyle } from '@/components/radar-v2/radar-styles'

import Map from 'ol/Map'
import { defaults as defaultInteractions } from 'ol/interaction/defaults'
import View from 'ol/View'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import TileLayer from 'ol/layer/Tile'
import XYZ from 'ol/source/XYZ'
import { fromLonLat, toLonLat } from 'ol/proj'
import GeoJSON from 'ol/format/GeoJSON'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { Fill, Stroke, Style } from 'ol/style'
import { getOfficialWarningHref } from '@/lib/warnings/alert-links'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

export const SELECTED_LOCATION_LAYER_NAME = 'selectedLocation'

function fitNational(map: Map, maxZoom = 6): void {
  map.getView().fit([...fromLonLat([-125, 24]), ...fromLonLat([-66, 50])], { padding: [12, 10, 12, 10], maxZoom })
}

export interface RadarCoordinates {
  latitude: number
  longitude: number
}

export interface RadarInspectorState {
  warningId?: string
  title: string
  body: string
  link?: string | null
}

export interface UseRadarMapEngineProps {
  locationName?: string
  isFullPage?: boolean
  national?: boolean
  selectedWarning?: NWSAlertDetail | null
  latitude?: number
  longitude?: number
  /** Actual user-selected place coordinates; null explicitly hides the marker (e.g. warning-only view). */
  markerLocation?: RadarCoordinates | null
  parsedUrlStateRef: RefObject<ParsedRadarUrlState>
}

export interface UseRadarMapEngineResult {
  mapRef: RefObject<HTMLDivElement | null>
  camera: RadarCamera | null
  moveCamera: (camera: RadarCamera) => void
  restoreClassicView: () => void
  showRadarArea: (area: 'local' | 'regional' | 'national') => void
  mapInstanceRef: RefObject<Map | null>
  radarLayerRef: RefObject<TileLayer<XYZ> | null>
  coverageLayerRef: RefObject<TileLayer<XYZ> | null>
  inspector: RadarInspectorState | null
  setInspector: React.Dispatch<React.SetStateAction<RadarInspectorState | null>>
}

function isValidCoordinates(latitude?: number, longitude?: number): boolean {
  return typeof latitude === 'number'
    && Number.isFinite(latitude)
    && typeof longitude === 'number'
    && Number.isFinite(longitude)
}

function resolveMarkerLocation(
  markerLocation: RadarCoordinates | null | undefined,
  selectedWarning: NWSAlertDetail | null | undefined,
  latitude?: number,
  longitude?: number,
): RadarCoordinates | null {
  if (markerLocation !== undefined) {
    return markerLocation && isValidCoordinates(markerLocation.latitude, markerLocation.longitude)
      ? markerLocation
      : null
  }
  if (selectedWarning) return null
  return isValidCoordinates(latitude, longitude)
    ? { latitude: latitude!, longitude: longitude! }
    : null
}

function getTrustedWeatherLink(uri: unknown): string | null {
  if (typeof uri !== 'string' || uri.trim() === '') return null
  try {
    const url = new URL(uri)
    if (url.protocol !== 'https:') return null
    const host = url.hostname.toLowerCase()
    if (host === 'weather.gov' || host.endsWith('.weather.gov')) {
      return url.href
    }
    return null
  } catch {
    return null
  }
}

export function radarInspectorFor(props: Record<string, unknown>): RadarInspectorState {
  return {
    warningId: props.event && typeof props.id === 'string' ? props.id : undefined,
    title: String(props.event ?? props.LABEL2 ?? props.category ?? 'Weather feature'),
    body: [
      props.headline,
      props.areaDesc,
      props.instruction,
      props.comments,
      props.location && props.state ? `${props.location}, ${props.state}` : null,
    ].filter(Boolean).map(String).join('\n\n') || 'No additional details available.',
    link: getTrustedWeatherLink(props.uri),
  }
}

export function useRadarMapEngine({
  national,
  selectedWarning,
  isFullPage = true,
  locationName,
  latitude,
  longitude,
  markerLocation,
  parsedUrlStateRef,
}: UseRadarMapEngineProps): UseRadarMapEngineResult {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<Map | null>(null)
  const radarLayerRef = useRef<TileLayer<XYZ> | null>(null)
  const coverageLayerRef = useRef<TileLayer<XYZ> | null>(null)
  const locationSourceRef = useRef<VectorSource | null>(null)
  const locationFeatureRef = useRef<Feature<Point> | null>(null)
  const initialCameraRef = useRef<{ latitude?: number; longitude?: number }>({ latitude, longitude })
  const initialView = useRef(parsedUrlStateRef.current)
  const [camera, setCamera] = useState<RadarCamera | null>(null)
  const refitWarning = useRef<(() => void) | null>(null)
  const lastCameraTargetRef = useRef<RadarCoordinates | null>(
    isValidCoordinates(latitude, longitude) ? { latitude: latitude!, longitude: longitude! } : null,
  )
  const [inspector, setInspector] = useState<RadarInspectorState | null>(null)

  const resolvedMarker = resolveMarkerLocation(markerLocation, selectedWarning, latitude, longitude)
  const markerLat = resolvedMarker?.latitude ?? null
  const markerLon = resolvedMarker?.longitude ?? null
  const locationLayerRef = useRef<VectorLayer | null>(null)
  const initialMarkerRef = useRef<RadarCoordinates | null>(resolvedMarker)

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return

    const locationSource = new VectorSource()
    const locationLayer = new VectorLayer({
      source: locationSource,
      style: selectedLocationStyle,
      declutter: 'geography',
      zIndex: 750,
    })
    locationLayer.set('name', SELECTED_LOCATION_LAYER_NAME)
    locationSourceRef.current = locationSource
    locationLayerRef.current = locationLayer

    if (initialMarkerRef.current) {
      const feature = new Feature({
        geometry: new Point(fromLonLat([
          initialMarkerRef.current.longitude,
          initialMarkerRef.current.latitude,
        ])),
      })
      locationFeatureRef.current = feature
      locationSource.addFeature(feature)
    }

    const initialLon = isValidCoordinates(initialCameraRef.current.latitude, initialCameraRef.current.longitude)
      ? initialCameraRef.current.longitude!
      : -98.5795
    const initialLat = isValidCoordinates(initialCameraRef.current.latitude, initialCameraRef.current.longitude)
      ? initialCameraRef.current.latitude!
      : 39.8283

    const target = mapRef.current
    const globeEnabled = isFullPage && process.env.NEXT_PUBLIC_RADAR_GLOBE === 'true'
    const restored = isFullPage ? initialView.current.center : null
    const zoom = isFullPage
      ? initialView.current.zoom ?? localRadarZoom(initialLat, target.clientWidth || 390)
      : DEFAULT_RADAR_ZOOM
    const map = new Map({
      target: mapRef.current,
      // Keep keyboard focus accessible without gating the first wheel or drag on it.
      interactions: isFullPage ? defaultInteractions({ onFocusOnly: false }) : undefined,
      // Pace bursts of cold HRRR tiles. Keep OpenLayers in charge of
      // prioritizing the visible extent and discarding obsolete queued work.
      maxTilesLoading: 6,
      // Bound the number of backing pixels repainted for every playback frame.
      // This doesn't change the geographic extent, map zoom or radar tile grid.
      pixelRatio: target.clientWidth < 640 ? Math.min(window.devicePixelRatio || 1, 1.25) : undefined,
      layers: [
        new TileLayer({
          className: 'radar-basemap-layer',
          properties: { name: 'carto' },
          source: new XYZ({
            url: CARTO_VOYAGER_URL,
            transition: 0,
            crossOrigin: 'anonymous',
            attributions: '&copy; CARTO &copy; OpenStreetMap',
          }),
          opacity: 1,
        }),
        locationLayer,
      ],
      view: new View({
        center: fromLonLat(restored ? [restored.longitude, restored.latitude] : [initialLon, initialLat]),
        zoom,
        minZoom: 1,
        multiWorld: globeEnabled && zoom < GLOBE_ZOOM_LIMIT,
        maxZoom: RADAR_VIEW_MAX_ZOOM,
      }),
    })

    mapInstanceRef.current = map
    if (national && !restored && initialView.current.zoom == null) {
      // On wide screens a tight US fit crops the horizon before the globe is fully curved.
      const basemap = initialView.current.tilePreferences.basemap
      const showHorizon = globeEnabled && (!basemap || basemap === 'light')
      const fit = () => {
        fitNational(map, showHorizon ? FULL_GLOBE_ZOOM : undefined)
        refitWarning.current = fit
      }
      fit()
    }
    if (isFullPage) {
      map.on('moveend', () => {
        const view = map.getView()
        const point = view.getCenter()
        const level = view.getZoom()
        if (!point || level == null) return
        const [longitude, latitude] = toLonLat(point)
        setCamera({ longitude, latitude, zoom: level })
      })
      map.on('pointerdrag', () => { refitWarning.current = null })
      map.getView().on('change:resolution', () => { refitWarning.current = null })
    }

    map.on('click', (event) => {
      if (map.get('measuring')) return
      const feature = map.forEachFeatureAtPixel(
        event.pixel,
        item => item,
        {
          layerFilter: (layer) => ['alerts', 'alertFill', 'spc', 'spcFill', 'stormReports', 'selectedWarning'].includes(layer.get('name')),
        },
      )
      if (!feature) {
        setInspector(null)
        return
      }
      const props = feature.getProperties() as Record<string, unknown>
      setInspector(radarInspectorFor(props))
    })

    const header = target.parentElement?.querySelector<HTMLElement>('[data-radar-header]')
    const dock = target.parentElement?.querySelector<HTMLElement>('[data-radar-dock]')
    const resizeObserver = new ResizeObserver(() => {
      map.updateSize()
      if (!isFullPage) return
      const view = map.getView()
      const center = view.getCenter()
      const top = header?.offsetHeight ?? 0
      const bottom = Math.min(dock?.offsetHeight ?? 0, Math.max(0, target.clientHeight - top - 80))
      if (view.padding?.[0] === top && view.padding?.[2] === bottom) return
      target.style.setProperty('--radar-dock', bottom + 'px')
      if (globeEnabled) {
        target.parentElement?.style.setProperty('--radar-header', top + 'px')
        target.parentElement?.style.setProperty('--radar-dock', bottom + 'px')
      }
      // OpenLayers adjusts the logical center when padding changes. Retain the user's pan.
      view.padding = [top, 0, bottom, 0]
      if (center) view.setCenter(center)
      refitWarning.current?.()
    })
    resizeObserver.observe(target)
    if (header) resizeObserver.observe(header)
    if (dock) resizeObserver.observe(dock)

    return () => {
      resizeObserver.disconnect()
      map.setTarget(undefined)
      map.dispose()
      mapInstanceRef.current = null
      radarLayerRef.current = null
      coverageLayerRef.current = null
      locationSourceRef.current = null
      locationLayerRef.current = null
      locationFeatureRef.current = null
    }
  }, [isFullPage, national])

  // Only the hidden view tracking the globe can move beyond the projected
  // world. OpenLayers sets its viewport constraints when constructing a View.
  function setGlobeTracking(tracking: boolean): void {
    const map = mapInstanceRef.current
    if (!map) return
    const view = map.getView()
    if (view.get('multiWorld') === tracking) return
    const next = new View({
      center: view.getCenter(),
      zoom: view.getZoom(),
      padding: view.padding,
      rotation: view.getRotation(),
      minZoom: 1,
      maxZoom: RADAR_VIEW_MAX_ZOOM,
      multiWorld: tracking,
    })
    map.setView(next)
    next.on('change:resolution', () => { refitWarning.current = null })
  }

  function showRadarArea(area: 'local' | 'regional' | 'national'): void {
    const map = mapInstanceRef.current
    if (!map || latitude == null || longitude == null) return
    refitWarning.current = null
    if (area === 'national') {
      fitNational(map)
      return
    }
    const width = mapRef.current?.clientWidth || 390
    map.getView().setCenter(fromLonLat([longitude, latitude]))
    map.getView().setZoom(area === 'local' ? localRadarZoom(latitude, width) : DEFAULT_RADAR_ZOOM)
  }

  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !isValidCoordinates(latitude, longitude)) return
    const prev = lastCameraTargetRef.current
    if (prev && prev.latitude === latitude && prev.longitude === longitude) return
    lastCameraTargetRef.current = { latitude: latitude!, longitude: longitude! }
    map.getView().setCenter(fromLonLat([longitude!, latitude!]))
    map.getView().setZoom(isFullPage ? localRadarZoom(latitude!, mapRef.current?.clientWidth || 390) : DEFAULT_RADAR_ZOOM)
  }, [latitude, longitude, isFullPage])

  useEffect(() => {
    const label = locationName?.split(',')[0].trim()
    if (!isFullPage || selectedWarning || !label || label.length > 36 || !/\p{L}/u.test(label)) return
    const layer = locationLayerRef.current
    layer?.setStyle([...selectedLocationStyle, placeLabel(label, 17, -24)])
    return () => { layer?.setStyle(selectedLocationStyle) }
  }, [isFullPage, locationName, selectedWarning])

  useEffect(() => {
    const source = locationSourceRef.current
    if (!source) return
    if (markerLat == null || markerLon == null) {
      source.clear()
      locationFeatureRef.current = null
      return
    }

    const projected = fromLonLat([markerLon, markerLat])
    const existing = locationFeatureRef.current
    if (existing) {
      existing.getGeometry()?.setCoordinates(projected)
      return
    }

    const feature = new Feature({
      geometry: new Point(projected),
    })
    locationFeatureRef.current = feature
    source.addFeature(feature)
  }, [markerLat, markerLon])

  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !selectedWarning?.geometry) return
    const { geometry, ...properties } = selectedWarning
    const source = new VectorSource({ features: new GeoJSON().readFeatures({
      type: 'Feature', geometry,
      properties: { ...properties, uri: getOfficialWarningHref(selectedWarning.id) },
    }, { featureProjection: 'EPSG:3857' }) })
    const fill = new VectorLayer({ source, zIndex: 560,
      style: new Style({ fill: new Fill({ color: 'rgba(250,204,21,0.12)' }) }),
    })
    const layer = new VectorLayer({ source, zIndex: 720,
      style: new Style({ stroke: new Stroke({ color: '#facc15', width: 4 }) }),
    })
    fill.set('name', 'selectedWarning')
    layer.set('name', 'selectedWarning')
    map.addLayer(fill)
    map.addLayer(layer)
    const extent = source.getExtent()
    if (!initialView.current.center && initialView.current.zoom == null && extent && extent.every(Number.isFinite)) {
      const fit = () => {
        map.getView().fit(extent, { padding: [24, 32, 24, 32], maxZoom: 10 })
        refitWarning.current = fit
      }
      fit()
    }
    return () => {
      refitWarning.current = null
      map.removeLayer(fill)
      map.removeLayer(layer)
    }
  }, [selectedWarning])

  return {
    mapRef,
    mapInstanceRef,
    camera,
    showRadarArea,
    restoreClassicView: () => setGlobeTracking(false),
    moveCamera({ latitude, longitude, zoom }) {
      setGlobeTracking(zoom < GLOBE_ZOOM_LIMIT)
      const view = mapInstanceRef.current?.getView()
      if (!view) return
      refitWarning.current = null
      view.setCenter(fromLonLat([longitude, latitude]))
      view.setZoom(zoom)
    },
    radarLayerRef,
    coverageLayerRef,
    inspector,
    setInspector,
  }
}
