'use client'

import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { GLOBE_ZOOM_LIMIT } from '@/components/radar-v2/radar-constants'
import { buildRainViewerCoverageTileTemplate } from '@/lib/radar/rainviewer'
import { radarInspectorFor } from './useRadarMapEngine'
import { radarTileGrid } from './useRadarOverlayLoader'
import type { RadarTileHealth } from '@/lib/radar/radar-tile-recovery'
import type { RadarGlobe } from '@/lib/radar/radar-globe'
import type { RadarCoordinates, UseRadarMapEngineResult } from './useRadarMapEngine'
import type { UseRadarOverlayLoaderResult } from './useRadarOverlayLoader'

export interface RadarGlobeState {
  active: boolean
  failed: boolean
  vectorMap: boolean
  container: RefObject<HTMLDivElement | null>
  renderer: RadarGlobe | null
  tileHealth: RadarTileHealth
  loading: boolean
  loadingRef: RefObject<boolean>
  world: () => void
  classic: () => void
}

/** OpenLayers owns the shared camera. Only the wide view needs a WebGL context. */
export function useRadarGlobe(
  enabled: boolean,
  map: UseRadarMapEngineResult,
  overlay: UseRadarOverlayLoaderResult,
  marker?: RadarCoordinates | null,
  vectorTiles?: string,
): RadarGlobeState | undefined {
  const [mode, setMode] = useState<'auto' | 'classic' | 'failed'>('auto')
  const [renderer, setRenderer] = useState<RadarGlobe | null>(null)
  const [tileHealth, setTileHealth] = useState<RadarTileHealth>('healthy')
  const [geographyFailed, setGeographyFailed] = useState(false)
  const globeTemplate = geographyFailed ? undefined : vectorTiles
  const [loading, setLoading] = useState(false)
  const loadingRef = useRef(false)
  const container = useRef<HTMLDivElement>(null)
  const active = enabled && mode === 'auto' && !!map.camera && map.camera.zoom < GLOBE_ZOOM_LIMIT
  const currentView = useEffectEvent(() => ({ camera: map.camera, marker }))
  const move = useEffectEvent((camera: NonNullable<typeof map.camera>) => {
    if (active) map.moveCamera(camera)
  })
  const restoreClassicView = useEffectEvent(map.restoreClassicView)
  const hasCamera = !!map.camera
  useEffect(() => {
    if (hasCamera && !active) restoreClassicView()
  }, [active, hasCamera])

  const { mapInstanceRef, setInspector } = map
  useEffect(() => {
    if (!active || !container.current) return
    const target = container.current
    const { camera, marker } = currentView()
    if (!camera) return
    let disposed = false
    let remove: (() => void) | undefined
    const fail = () => {
      if (!disposed) setMode('failed')
    }
    const timeout = window.setTimeout(fail, 15000)
    void import('@/lib/radar/radar-globe').then(({ createRadarGlobe }) => {
      if (disposed) return
      remove = createRadarGlobe({
        container: target,
        center: [camera.longitude, camera.latitude],
        zoom: camera.zoom,
        marker,
        onReady: globe => {
          window.clearTimeout(timeout)
          if (!disposed) setRenderer(globe)
        },
        onTileHealth: health => { if (!disposed) setTileHealth(health) },
        onLoading: pending => {
          if (disposed) return
          loadingRef.current = pending
          setLoading(pending)
        },
        onMove: camera => { if (!disposed) move(camera) },
        onInspect: props => setInspector(props ? radarInspectorFor(props) : null),
        onGeographyError: () => { if (!disposed) setGeographyFailed(true) },
        onError: fail,
      })
    }).catch(fail)
    return () => {
      disposed = true
      window.clearTimeout(timeout)
      remove?.()
      loadingRef.current = false
      setTileHealth('healthy')
      setLoading(false)
      setGeographyFailed(false)
      setRenderer(null)
    }
  }, [active, setInspector])

  // Avoid requesting the same playback tiles on the obscured map.
  useEffect(() => {
    if (!renderer || !active) return
    const group = mapInstanceRef.current?.getLayerGroup()
    group?.setVisible(false)
    return () => { group?.setVisible(true) }
  }, [renderer, active, mapInstanceRef])

  const { activeLayers, alertsGeoJson, spcGeoJson, stormReports, metadata, opacity, tilePreferences } = overlay
  const path = overlay.frames[overlay.frameIndex]?.tilePath
  useEffect(() => {
    // Removing the optional vector source restores the raster without resetting the camera.
    if (!vectorTiles) setGeographyFailed(false)
    if (renderer && active) renderer.updateGeography(globeTemplate, tilePreferences.states !== false)
  }, [renderer, active, vectorTiles, globeTemplate, tilePreferences.states])

  useEffect(() => {
    if (!renderer || !active) return
    const grid = metadata && path ? radarTileGrid(path, metadata, tilePreferences) : null
    const size = metadata?.rainviewer.tileSize ?? 512
    const coverage = metadata && tilePreferences.coverage
      ? buildRainViewerCoverageTileTemplate(metadata.rainviewer.host, { size }) : null
    renderer.updateTiles(activeLayers.precipitation ? grid : null, coverage, size, opacity)
  }, [renderer, active, activeLayers.precipitation, path, metadata, opacity, tilePreferences])

  useEffect(() => {
    if (renderer && active) renderer.updateOverlays(activeLayers, alertsGeoJson, spcGeoJson, stormReports)
  }, [renderer, active, activeLayers, alertsGeoJson, spcGeoJson, stormReports])

  if (!enabled) return undefined
  return {
    active, container, renderer: active ? renderer : null, tileHealth, loading, loadingRef, vectorMap: !!globeTemplate,
    failed: mode === 'failed',
    classic: () => setMode('classic'),
    world() {
      if (!map.camera) return
      setMode('auto')
      const latitude = Math.max(-55, Math.min(55, map.camera.latitude))
      map.moveCamera({ ...map.camera, latitude, zoom: 2 })
    },
  }
}
