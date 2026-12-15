'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import type Map from 'ol/Map'
import ImageLayer from 'ol/layer/Image'
import type { ImageSourceEvent } from 'ol/source/Image'
import ImageWMS from 'ol/source/ImageWMS'
import { useRemoteData } from '@/hooks/useRemoteData'
import { observationAt, observationRegion, SERVICES, type ObservationKind, type ObservationLayer } from '@/lib/radar/observation-time'
import type { RadarCamera } from '@/lib/radar/radar-camera'

// A pan can replace the requested extent while an older image is still loading.
class ObservationSource extends ImageWMS {
  isCurrent(event: ImageSourceEvent): boolean {
    return this.image === event.image
  }
}

export function useRadarObservation(kind: ObservationKind, mapRef: RefObject<Map | null>, camera: RadarCamera | null,
  frame: number | null, forecast: boolean) {
  const [enabled, setEnabled] = useState(false)
  const [opacity, setOpacity] = useState(kind === 'satellite' ? 0.55 : 0.85)
  const [status, setStatus] = useState('')
  const region = camera && observationRegion(camera.latitude, camera.longitude)
  const url = '/api/radar/observations?kind=' + kind
  const { data, error, isLoading } = useRemoteData<ObservationLayer[]>({
    key: enabled && region && !forecast ? url : null,
    cacheTtlMs: 120000, refreshMs: 120000, keepPreviousData: true,
    fetcher: async signal => {
      const res = await fetch(url, { signal })
      if (!res.ok) throw new Error('Catalog unavailable')
      return res.json()
    },
  })
  const product = region ? data?.[0] : null
  const at = enabled && !forecast && !error && product && frame != null ? observationAt(product.times, frame, kind === 'satellite' ? 10 : 15) : null
  const name = product?.name
  const layerRef = useRef<ImageLayer<ImageWMS> | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !enabled) return
    const layer = new ImageLayer<ImageWMS>({ zIndex: kind === 'satellite' ? 450 : 535, className: 'radar-' + kind })
    layerRef.current = layer
    map.addLayer(layer)
    return () => { layerRef.current = null; map.removeLayer(layer); layer.dispose() }
  }, [enabled, mapRef, kind])
  useEffect(() => { layerRef.current?.setOpacity(opacity) }, [enabled, opacity])
  useEffect(() => {
    const layer = layerRef.current
    if (!layer || at == null || !name) return
    const date = new Date(at).toISOString()
    const source = new ObservationSource({
      url: SERVICES[kind], ratio: 1, hidpi: false, projection: 'EPSG:3857',
      params: { LAYERS: name, TIME: date, FORMAT: 'image/png', TRANSPARENT: true },
      attributions: kind === 'satellite' ? 'NOAA GOES · nowCOAST' : 'NOAA/NWS nowCOAST · Vaisala NLDN/GLD360 density',
    })
    let timer: ReturnType<typeof setTimeout>
    const fail = (event: ImageSourceEvent) => {
      if (!source.isCurrent(event)) return
      clearTimeout(timer)
      setStatus('Image unavailable')
      layer.setVisible(false)
    }
    const start = (event: ImageSourceEvent) => {
      if (!source.isCurrent(event)) return
      clearTimeout(timer)
      timer = setTimeout(() => fail(event), 10000)
      setStatus('Loading…')
    }
    const done = (event: ImageSourceEvent) => {
      if (!source.isCurrent(event)) return
      clearTimeout(timer)
      setStatus('')
      layer.setVisible(true)
    }
    source.on('imageloadstart', start)
    source.on('imageloaderror', fail)
    source.on('imageloadend', done)
    layer.setSource(source)
    layer.setVisible(true)
    return () => {
      clearTimeout(timer)
      source.un('imageloadstart', start)
      source.un('imageloaderror', fail)
      source.un('imageloadend', done)
      layer.setVisible(false)
      layer.setSource(null)
      source.dispose()
    }
  }, [at, name, kind])
  const age = at != null && frame != null ? Math.floor((frame - at) / 60000) : 0
  const message = forecast ? 'Observations hidden during forecast'
    : !region ? 'Outside pilot coverage' : error ? 'Feed unavailable'
      : isLoading && !data ? 'Finding scans…' : at == null ? 'Missing or delayed scan'
        : status || new Date(at).toISOString().slice(11, 16) + ' UTC · ' + (age ? age + ' min before frame' : 'at frame time')
  const legend = name ? SERVICES[kind] + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&FORMAT=image/png&LAYER=' + encodeURIComponent(name) : null
  return { enabled, setEnabled, opacity, setOpacity, message, legend, kind }
}
