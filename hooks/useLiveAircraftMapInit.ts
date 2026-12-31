'use client'

import { useEffect, type MutableRefObject, type RefObject } from 'react'
import {
  GeolocateControl,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl'
import {
  AIRCRAFT_ICON_ID,
  AIRCRAFT_LABEL_LAYER_ID,
  AIRCRAFT_LAYER_ID,
  AIRCRAFT_MAP_STYLE,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  emptyLineCollection,
  toFeatureCollection,
} from '@/lib/aviation/live-map-geojson'
import { AREA_COLORS } from '@/lib/aviation/weather-areas'
import { loadAirplaneIcon } from '@/lib/aviation/airplane-icon'
import type { Aircraft } from '@/lib/aviation/aircraft-types'

type UseLiveAircraftMapInitArgs = {
  containerRef: RefObject<HTMLDivElement | null>
  mapRef: MutableRefObject<MapLibreMap | null>
  aircraftByIdRef: MutableRefObject<Map<string, Aircraft>>
  onSelectRef: MutableRefObject<((aircraft: Aircraft | null) => void) | undefined>
  onInspect: (ids: string[]) => void
  setMapReady: (ready: boolean) => void
}

export function useLiveAircraftMapInit({
  containerRef,
  mapRef,
  aircraftByIdRef,
  onSelectRef,
  onInspect,
  setMapReady,
}: UseLiveAircraftMapInitArgs) {
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    // The default relative URL cannot resolve MapLibre's worker in a Next bundle.
    setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href)
    const map = new MapLibreMap({
      container: containerRef.current,
      style: AIRCRAFT_MAP_STYLE,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      attributionControl: { compact: false },
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(
      new GeolocateControl({
        positionOptions: { enableHighAccuracy: false },
        trackUserLocation: false,
      }),
      'top-right',
    )

    let cancelled = false
    map.on('load', () => {
      void (async () => {
        if (!map.hasImage(AIRCRAFT_ICON_ID)) {
          const icon = await loadAirplaneIcon(128)
          if (cancelled || !mapRef.current) return
          if (!map.hasImage(AIRCRAFT_ICON_ID)) {
            map.addImage(AIRCRAFT_ICON_ID, icon, { pixelRatio: 2 })
          }
        }
        if (cancelled || !mapRef.current) return

        map.addSource('advisories', { type: 'geojson', data: emptyLineCollection() })
        for (const type of ['AIRMET', 'SIGMET'] as const) {
          const color = AREA_COLORS[type]
          map.addLayer({
            id: type, type: 'fill', source: 'advisories',
            filter: ['==', ['get', 'type'], type],
            paint: { 'fill-color': color, 'fill-opacity': 0.16 },
          })
          map.addLayer({
            id: type + '-edge', type: 'line', source: 'advisories',
            filter: ['==', ['get', 'type'], type],
            paint: { 'line-color': color, 'line-width': 1.6, 'line-opacity': 0.85,
              ...(type === 'AIRMET' && { 'line-dasharray': [4, 2] }) },
          })
        }

        map.addSource('route-line', {
          type: 'geojson',
          data: emptyLineCollection(),
        })
        map.addSource('route-airports', {
          type: 'geojson',
          data: emptyLineCollection(),
        })
        map.addSource('trail-line', {
          type: 'geojson',
          data: emptyLineCollection(),
        })
        map.addSource('aircraft', {
          type: 'geojson',
          data: toFeatureCollection([]),
          promoteId: 'icao24',
        })

        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route-line',
          filter: ['==', ['get', 'kind'], 'estimated'],
          paint: {
            'line-color': '#0284c7',
            'line-width': 3,
            'line-opacity': 0.85,
            'line-dasharray': [2, 1],
          },
        })
        map.addLayer({
          id: 'filed-route', type: 'line', source: 'route-line',
          filter: ['==', ['get', 'kind'], 'filed'],
          paint: { 'line-color': '#0456ad', 'line-width': 3.5 },
        })
        map.addLayer({
          id: 'filed-fixes', type: 'circle', source: 'route-line',
          filter: ['==', ['geometry-type'], 'Point'],
          paint: { 'circle-color': '#ffffff', 'circle-stroke-color': '#0456ad',
            'circle-stroke-width': 2, 'circle-radius': 3 },
        })
        map.addLayer({
          id: 'filed-labels', type: 'symbol', source: 'route-line', minzoom: 4,
          filter: ['==', ['geometry-type'], 'Point'],
          layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, -1.2],
            'text-font': ['Noto Sans Regular'] },
          paint: { 'text-color': '#043469', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
        })
        map.addLayer({
          id: 'trail-line',
          type: 'line',
          source: 'trail-line',
          paint: {
            'line-color': '#ca8a04',
            'line-width': 2,
            'line-opacity': 0.9,
          },
        })
        map.addLayer({
          id: 'route-airports',
          type: 'circle',
          source: 'route-airports',
          paint: {
            'circle-radius': 7,
            'circle-color': [
              'match',
              ['get', 'role'],
              'origin',
              '#16a34a',
              'destination',
              '#dc2626',
              '#64748b',
            ],
            'circle-stroke-color': '#0f172a',
            'circle-stroke-width': 2,
          },
        })
        map.addLayer({
          id: 'route-airport-labels',
          type: 'symbol',
          source: 'route-airports',
          layout: {
            'text-field': ['get', 'label'],
            'text-size': 11,
            'text-offset': [0, 1.4],
            'text-font': ['Noto Sans Bold'],
          },
          paint: {
            'text-color': '#0f172a',
            'text-halo-color': '#f8fafc',
            'text-halo-width': 1.5,
          },
        })
        map.addLayer({
          id: AIRCRAFT_LAYER_ID,
          type: 'symbol',
          source: 'aircraft',
          layout: {
            'icon-image': AIRCRAFT_ICON_ID,
            'icon-rotate': ['coalesce', ['get', 'track'], 0],
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'map',
            'icon-allow-overlap': false,
            'icon-ignore-placement': false,
            'icon-padding': 2,
            'icon-size': [
              'interpolate',
              ['linear'],
              ['zoom'],
              4,
              0.6,
              7,
              0.9,
              10,
              1.15,
            ],
          },
          paint: {
            'icon-opacity': 0.98,
          },
        })
        map.addLayer({
          id: AIRCRAFT_LABEL_LAYER_ID,
          type: 'symbol',
          source: 'aircraft',
          layout: {
            'text-field': ['get', 'callsign'],
            'text-size': 10,
            'text-offset': [0, 1.35],
            'text-optional': true,
            'text-allow-overlap': false,
            'text-ignore-placement': false,
            'text-font': ['Noto Sans Regular'],
          },
          paint: {
            'text-color': '#0f172a',
            'text-halo-color': '#f8fafc',
            'text-halo-width': 1.25,
          },
          minzoom: 8,
          filter: ['==', ['get', 'icao24'], ''],
        })
        setMapReady(true)
      })()
    })

    map.on('click', AIRCRAFT_LAYER_ID, (e) => {
      const feature = e.features?.[0]
      const icao = feature?.properties?.icao24 as string | undefined
      if (!icao) return
      const aircraft = aircraftByIdRef.current.get(icao) ?? null
      onSelectRef.current?.(aircraft)
    })

    const interactiveLayers = [AIRCRAFT_LAYER_ID, 'SIGMET', 'AIRMET']
    map.on('click', (e) => {
      if (!map.getLayer(AIRCRAFT_LAYER_ID)) return
      const hits = map.queryRenderedFeatures(e.point, { layers: interactiveLayers })
      if (hits.some(hit => hit.layer.id === AIRCRAFT_LAYER_ID)) {
        onInspect([])
        return
      }
      onInspect(hits.map(hit => hit.properties.id))
      if (!hits.length) onSelectRef.current?.(null)
    })

    map.on('mouseenter', interactiveLayers, () => {
      map.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', interactiveLayers, () => {
      map.getCanvas().style.cursor = ''
    })

    mapRef.current = map
    return () => {
      cancelled = true
      map.remove()
      mapRef.current = null
    }
  }, [aircraftByIdRef, containerRef, mapRef, onInspect, onSelectRef, setMapReady])
}
