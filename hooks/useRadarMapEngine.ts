'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ParsedRadarUrlState } from '@/lib/radar'
import { DEFAULT_RADAR_ZOOM } from '@/lib/radar'
import { CARTO_VOYAGER_URL } from '@/components/radar-v2/radar-constants'
import { selectedLocationStyle } from '@/components/radar-v2/radar-styles'
import { RAINVIEWER_MAX_ZOOM } from '@/lib/radar/rainviewer'

import Map from 'ol/Map'
import View from 'ol/View'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import TileLayer from 'ol/layer/Tile'
import XYZ from 'ol/source/XYZ'
import { fromLonLat } from 'ol/proj'
import GeoJSON from 'ol/format/GeoJSON'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { Fill, Stroke, Style } from 'ol/style'
import { getOfficialWarningHref } from '@/lib/warnings/alert-links'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'

export const SELECTED_LOCATION_LAYER_NAME = 'selectedLocation'

export interface RadarCoordinates {
  latitude: number
  longitude: number
}

export interface RadarInspectorState {
  title: string
  body: string
  link?: string | null
}

export interface UseRadarMapEngineProps {
  selectedWarning?: NWSAlertDetail | null
  latitude?: number
  longitude?: number
  /** Actual user-selected place coordinates; null explicitly hides the marker (e.g. warning-only view). */
  markerLocation?: RadarCoordinates | null
  parsedUrlStateRef: RefObject<ParsedRadarUrlState>
}

export interface UseRadarMapEngineResult {
  mapRef: RefObject<HTMLDivElement | null>
  mapInstanceRef: RefObject<Map | null>
  radarLayerRef: RefObject<TileLayer<XYZ> | null>
  coverageLayerRef: RefObject<TileLayer<XYZ> | null>
  inspector: RadarInspectorState | null
  setInspector: (inspector: RadarInspectorState | null) => void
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

export function useRadarMapEngine({
  selectedWarning,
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
  const initialZoomRef = useRef<number | null>(parsedUrlStateRef.current.zoom)
  const parsedUrlStateLatestRef = useRef(parsedUrlStateRef)
  parsedUrlStateLatestRef.current = parsedUrlStateRef
  const lastCameraTargetRef = useRef<RadarCoordinates | null>(
    isValidCoordinates(latitude, longitude) ? { latitude: latitude!, longitude: longitude! } : null,
  )
  const [inspector, setInspector] = useState<RadarInspectorState | null>(null)

  const resolvedMarker = resolveMarkerLocation(markerLocation, selectedWarning, latitude, longitude)
  const markerLat = resolvedMarker?.latitude ?? null
  const markerLon = resolvedMarker?.longitude ?? null
  const initialMarkerRef = useRef<RadarCoordinates | null>(resolvedMarker)

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return

    const locationSource = new VectorSource()
    const locationLayer = new VectorLayer({
      source: locationSource,
      style: selectedLocationStyle,
      zIndex: 750,
    })
    locationLayer.set('name', SELECTED_LOCATION_LAYER_NAME)
    locationSourceRef.current = locationSource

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

    const map = new Map({
      target: mapRef.current,
      layers: [
        new TileLayer({
          className: 'radar-basemap-layer',
          source: new XYZ({
            url: CARTO_VOYAGER_URL,
            crossOrigin: 'anonymous',
            attributions: '&copy; CARTO &copy; OpenStreetMap',
          }),
          opacity: 1,
        }),
        locationLayer,
      ],
      view: new View({
        center: fromLonLat([initialLon, initialLat]),
        zoom: initialZoomRef.current ?? DEFAULT_RADAR_ZOOM,
        maxZoom: RAINVIEWER_MAX_ZOOM,
      }),
    })

    mapInstanceRef.current = map

    map.on('click', (event) => {
      const feature = map.forEachFeatureAtPixel(
        event.pixel,
        (item, layer) => (layer?.get('name') === SELECTED_LOCATION_LAYER_NAME ? undefined : item),
        {
          layerFilter: (layer) => layer.get('name') !== SELECTED_LOCATION_LAYER_NAME,
        },
      )
      if (!feature) {
        setInspector(null)
        return
      }
      const props = feature.getProperties() as Record<string, unknown>
      setInspector({
        title: String(props.event ?? props.LABEL2 ?? props.category ?? 'Weather feature'),
        body: [
          props.headline,
          props.areaDesc,
          props.instruction,
          props.comments,
          props.location && props.state ? `${props.location}, ${props.state}` : null,
        ].filter(Boolean).map(String).join('\n\n') || 'No additional details available.',
        link: getTrustedWeatherLink(props.uri),
      })
    })

    const resizeObserver = new ResizeObserver(() => map.updateSize())
    if (mapRef.current) resizeObserver.observe(mapRef.current)

    return () => {
      resizeObserver.disconnect()
      map.setTarget(undefined)
      map.dispose()
      mapInstanceRef.current = null
      radarLayerRef.current = null
      coverageLayerRef.current = null
      locationSourceRef.current = null
      locationFeatureRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !isValidCoordinates(latitude, longitude)) return
    const prev = lastCameraTargetRef.current
    if (prev && prev.latitude === latitude && prev.longitude === longitude) return
    lastCameraTargetRef.current = { latitude: latitude!, longitude: longitude! }
    map.getView().setCenter(fromLonLat([longitude!, latitude!]))
    map.getView().setZoom(parsedUrlStateLatestRef.current.current.zoom ?? DEFAULT_RADAR_ZOOM)
  }, [latitude, longitude])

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
    const layer = new VectorLayer({ source, zIndex: 500,
      style: new Style({ stroke: new Stroke({ color: '#facc15', width: 4 }), fill: new Fill({ color: 'rgba(250,204,21,0.12)' }) }),
    })
    map.addLayer(layer)
    const extent = source.getExtent()
    if (extent && extent.every(Number.isFinite)) {
      map.getView().fit(extent, { padding: [100, 50, 200, 50], maxZoom: 10 })
    }
    return () => { map.removeLayer(layer) }
  }, [selectedWarning])

  return {
    mapRef,
    mapInstanceRef,
    radarLayerRef,
    coverageLayerRef,
    inspector,
    setInspector,
  }
}
