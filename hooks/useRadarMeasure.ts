'use client'

import { useCallback, useEffect, useState, type RefObject } from 'react'
import type Map from 'ol/Map'
import Feature from 'ol/Feature'
import LineString from 'ol/geom/LineString'
import Point from 'ol/geom/Point'
import { circular } from 'ol/geom/Polygon'
import VectorLayer from 'ol/layer/Vector'
import { fromLonLat, toLonLat } from 'ol/proj'
import VectorSource from 'ol/source/Vector'
import { getDistance } from 'ol/sphere'
import { Fill, Stroke, Style, Text, Circle } from 'ol/style'
import { useAuth } from '@/lib/auth'
import { userCacheService } from '@/lib/user-cache-service'
import { resolveUnitSystem } from '@/lib/preferences/resolve'
import type { RadarCoordinates } from './useRadarMapEngine'

export function useRadarMeasure(mapRef: RefObject<Map | null>, place?: RadarCoordinates | null) {
  const { preferences } = useAuth()
  const [localUnits] = useState(() => userCacheService.getUnitSystem())
  const metric = resolveUnitSystem(preferences, localUnits) === 'metric'
  const unit = metric ? 'km' : 'mi'
  const meters = metric ? 1000 : 1609.344
  const [points, setPoints] = useState<number[][]>([])
  const [spacing, setSpacing] = useState(0)
  const [picking, setPicking] = useState(false)
  const clear = useCallback(() => {
    setPoints([])
    setSpacing(0)
    setPicking(false)
  }, [])
  const pick = useCallback((coordinate?: number[]) => {
    if (!coordinate || !picking) return
    // Draw across the nearest world copy at the antimeridian.
    const width = 2 * Math.PI * 6378137
    const x = coordinate[0]
    const offset = points.length ? Math.round((points[0][0] - x) / width) * width : 0
    setPoints([...points, [x + offset, coordinate[1]]])
    if (points.length) setPicking(false)
  }, [picking, points])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !picking) return
    map.set('measuring', true)
    const clicked = (event: { coordinate: number[] }) => pick(event.coordinate)
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') clear() }
    map.on('click', clicked)
    window.addEventListener('keydown', cancel)
    return () => {
      map.un('click', clicked)
      map.unset('measuring')
      window.removeEventListener('keydown', cancel)
    }
  }, [mapRef, picking, pick, clear])

  const lat = place?.latitude
  const lon = place?.longitude
  useEffect(() => {
    const map = mapRef.current
    if (!map || (!spacing && !points.length)) return
    const source = new VectorSource()
    const layer = new VectorLayer({ source, zIndex: 630, className: 'radar-measure' })
    const stroke = new Stroke({ color: '#12273e', width: 2 })
    const white = new Fill({ color: '#fff' })
    for (const point of points) {
      const marker = new Feature(new Point(point))
      marker.setStyle(new Style({ image: new Circle({ radius: 5, stroke, fill: white }) }))
      source.addFeature(marker)
    }
    if (points.length === 2) {
      const edge = new Feature(new LineString(points))
      edge.setStyle([new Style({ stroke: new Stroke({ color: '#fff', width: 5 }) }), new Style({ stroke })])
      source.addFeature(edge)
    }
    const anchor = points[0] ?? (lat != null && lon != null ? fromLonLat([lon, lat]) : null)
    if (anchor && spacing) {
      for (let i = 1; i <= 3; i++) {
        const ring = circular(toLonLat(anchor), spacing * meters * i, 128).transform('EPSG:4326', 'EPSG:3857')
        const feature = new Feature(ring)
        feature.setStyle([
          new Style({ stroke: new Stroke({ width: 4, color: '#ffffffaa' }) }),
          new Style({ stroke: new Stroke({ width: 2, color: '#12273e', lineDash: [5, 5] }),
            text: new Text({ text: spacing * i + ' ' + unit, placement: 'line', repeat: 260,
              font: 'bold 13px sans-serif', stroke: new Stroke({ color: 'white', width: 4 }) }) }),
        ])
        source.addFeature(feature)
      }
    }
    map.addLayer(layer)
    return () => { map.removeLayer(layer); layer.dispose(); source.dispose() }
  }, [mapRef, points, spacing, lat, lon, meters, unit])

  return {
    clear, unit, spacing, setSpacing, picking, hasAnchor: Boolean(points.length || place),
    start: () => { setPoints([]); setPicking(true) },
    pickCenter: () => pick(mapRef.current?.getView().getCenter()),
    prompt: picking ? (points.length ? 'Pick the end point' : 'Pick the start point') : null,
    distance: points.length === 2
      ? (getDistance(toLonLat(points[0]), toLonLat(points[1])) / meters).toFixed(1) + ' ' + unit : null,
  }
}
