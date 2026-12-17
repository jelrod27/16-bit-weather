'use client'

import { useEffect, useMemo, useState, type RefObject } from 'react'
import type Map from 'ol/Map'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import { fromLonLat, transformExtent } from 'ol/proj'
import { Circle, Fill, Stroke, Style } from 'ol/style'
import { useRemoteData } from '@/hooks/useRemoteData'
import { FLASH_BANDS, FLASH_WINDOW, flashBand, flashViewport, flashMessage, visibleFlashes, type Bounds, type FlashReport } from '@/lib/radar/flashes'

const styles = FLASH_BANDS.map(({ color, radius }) => new Style({
  image: new Circle({ radius, fill: new Fill({ color }), stroke: new Stroke({ color: '#181321', width: 1 }) }),
}))

interface RadarFlashesResult {
  kind: 'flashes'
  enabled: boolean
  setEnabled: (enabled: boolean) => void
  opacity: number
  setOpacity: (opacity: number) => void
  message: string
  legend: null
}

export function useRadarFlashes(mapRef: RefObject<Map | null>, frame: number | null, forecast: boolean): RadarFlashesResult {
  const [enabled, setEnabled] = useState(false)
  const [opacity, setOpacity] = useState(0.9)
  const [parts, setParts] = useState<Bounds[]>([])
  useEffect(() => {
    const map = mapRef.current
    if (!enabled || !map) return
    const update = () => {
      const view = map.getView()
      const extent = transformExtent(view.calculateExtent(map.getSize()), view.getProjection(), 'EPSG:4326')
      setParts(flashViewport(extent))
    }
    update()
    map.on('moveend', update)
    map.on('change:size', update)
    return () => {
      map.un('moveend', update)
      map.un('change:size', update)
      setParts([])
    }
  }, [mapRef, enabled])

  const end = frame && frame % FLASH_WINDOW === 0 ? frame : null
  // A split viewport needs one enclosing request, then an exact local clip.
  const bounds = parts.length === 2 ? [parts[1][0], parts[0][1], parts[0][2], parts[0][3]] : parts[0]
  const key = enabled && !forecast && bounds && end
    ? '/api/radar/flashes?end=' + end + '&bbox=' + bounds.map(v => v.toFixed(5)).join(',') : null
  const { data, error } = useRemoteData({
    key, cacheTtlMs: 20000, refreshMs: 30000,
    keepPreviousData: true, clearDataOnError: true,
    fetcher: async signal => {
      const res = await fetch(key!, { signal })
      if (!res.ok) throw new Error('GLM unavailable')
      const report: FlashReport = await res.json()
      const displayable = report.status === 'complete' || report.status === 'partial'
      if (!Array.isArray(report.flashes) || (displayable && report.through !== end)) {
        throw new Error('Invalid GLM interval')
      }
      return { key, report }
    },
  })
  const report = useMemo(() => {
    if (!key || !end || data?.key !== key || error) return null
    const flashes = parts.flatMap(part => visibleFlashes(data.report.flashes, end, part))
    return { ...data.report, flashes }
  }, [key, end, data, error, parts])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !end || !report || (report.status !== 'complete' && report.status !== 'partial')) return
    const resolution = map.getView().getResolution()
    if (!resolution) return
    // Keep the newest flash per 12 CSS pixel grid cell at the current zoom.
    // The count in the legend remains the full count in the viewport.
    const cells = new Set<string>()
    const features = []
    for (const [time, lon, lat] of [...report.flashes].sort((a, b) => b[0] - a[0])) {
      const xy = fromLonLat([lon, lat])
      const cell = xy.map(value => Math.floor(value / (12 * resolution))).join(',')
      if (cells.has(cell)) continue
      cells.add(cell)
      const point = new Feature(new Point(xy))
      point.setStyle(styles[flashBand(time, end)!])
      features.push(point)
    }
    if (!features.length) return
    const source = new VectorSource({ features, wrapX: true, attributions: 'NOAA GOES-19 GLM' })
    const layer = new VectorLayer({ source, zIndex: 537, opacity, className: 'radar-flashes', renderBuffer: 6 })
    map.addLayer(layer)
    return () => { map.removeLayer(layer); layer.dispose(); source.dispose() }
  }, [mapRef, end, report, opacity])
  const message = forecast ? 'Observations hidden during forecast'
    : !bounds ? 'Outside pilot coverage' : !end ? 'No matching interval'
      : error ? 'Feed unavailable' : report ? flashMessage(report) : 'Loading flashes…'
  return { kind: 'flashes', enabled, setEnabled, opacity, setOpacity, message, legend: null }
}
