'use client'

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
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
  visible: boolean
  interactive: boolean
  failed: boolean
  countyError: boolean
  counties: boolean
  zoomIn: () => void
  zoomOut: () => void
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
  markerName?: string,
): RadarGlobeState | undefined {
  const [mode, setMode] = useState<'auto' | 'classic' | 'failed'>('auto')
  const [visible, setVisible] = useState(false)
  const [interactive, setInteractive] = useState(false)
  const [renderer, setRenderer] = useState<RadarGlobe | null>(null)
  const [tileHealth, setTileHealth] = useState<RadarTileHealth>('healthy')
  const [countyError, setCountyError] = useState(false)
  const [geographyFailed, setGeographyFailed] = useState(false)
  const globeTemplate = geographyFailed ? undefined : vectorTiles
  const [loading, setLoading] = useState(false)
  const loadingRef = useRef(false)
  const container = useRef<HTMLDivElement>(null)
  const [navigating, setNavigating] = useState(false)
  const active = enabled && !navigating && mode === 'auto' && !!map.camera && map.camera.zoom < GLOBE_ZOOM_LIMIT
  const currentView = useEffectEvent(() => ({ camera: map.camera, marker, markerName }))
  const move = useEffectEvent((camera: NonNullable<typeof map.camera>) => {
    if (active) map.moveCamera(camera)
  })
  const restoreClassicView = useEffectEvent(map.restoreClassicView)
  const hasCamera = !!map.camera
  useEffect(() => {
    if (hasCamera && !active && !navigating) restoreClassicView()
  }, [active, hasCamera, navigating])

  const { mapInstanceRef, setInspector } = map
  // If the visible local map moves during startup, discard the pending globe.
  // Recreate it from the settled camera after the last gesture in the sequence.
  useLayoutEffect(() => {
    if (!hasCamera || !enabled || interactive || mode !== 'auto') return
    const local = mapInstanceRef.current
    if (!local) return
    let timer: number | undefined
    const start = () => {
      const view = local.getView()
      if (!view.getAnimating() && !view.getInteracting()) return
      window.clearTimeout(timer)
      setNavigating(true)
    }
    const end = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setNavigating(false), 500)
    }
    local.on('movestart', start)
    local.on('moveend', end)
    return () => {
      local.un('movestart', start)
      local.un('moveend', end)
      window.clearTimeout(timer)
      setNavigating(false)
    }
  }, [enabled, hasCamera, interactive, mapInstanceRef, mode])

  useEffect(() => {
    if (!active || !container.current) return
    const target = container.current
    const { camera, marker, markerName } = currentView()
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
        marker, markerName, getPadding: () => mapInstanceRef.current?.getView().padding,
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
        onCountyError: () => { if (!disposed) setCountyError(true) },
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
      setCountyError(false)
      setRenderer(null)
      setVisible(false)
      setInteractive(false)
    }
  }, [active, setInspector, mapInstanceRef])

  // Leave the local canvas in place for the short dissolve, then stop
  // requesting playback tiles on the obscured map. Restore it before paint.
  useLayoutEffect(() => {
    if (!visible || !active) return
    const local = mapInstanceRef.current
    const group = local?.getLayerGroup()
    // Slow WebGL startup can delay the compositor beyond a fixed timer.
    // Reduced motion has no transition, so the empty list settles immediately.
    const transitions = container.current?.parentElement?.getAnimations() ?? []
    let disposed = false
    void Promise.allSettled(transitions.map(animation => animation.finished)).then(() => {
      if (disposed) return
      // Hand off clicks and keyboard focus only after the new map has faded in.
      group?.setVisible(false)
      setInteractive(true)
    })
    return () => {
      disposed = true
      group?.setVisible(true)
      local?.renderSync()
    }
  }, [visible, active, mapInstanceRef])

  const { activeLayers, alertsGeoJson, spcGeoJson, stormReports, metadata, opacity, tilePreferences } = overlay
  const counties = tilePreferences.counties !== false
  const path = overlay.frames[overlay.frameIndex]?.tilePath
  useEffect(() => {
    // Removing the optional vector source restores the raster without resetting the camera.
    if (!vectorTiles) setGeographyFailed(false)
    if (renderer && active) renderer.updateGeography(globeTemplate, tilePreferences.states !== false, counties)
  }, [renderer, active, vectorTiles, globeTemplate, tilePreferences.states, counties])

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

  // Keep the local map behind the incoming globe until the first weather
  // frame is painted. Slow optional tiles must never hold up interaction.
  useEffect(() => {
    if (!renderer || !active) return
    const reveal = () => setVisible(true)
    const cancel = renderer.onFirstPaint(reveal)
    const timeout = window.setTimeout(reveal, 1200)
    return () => {
      window.clearTimeout(timeout)
      cancel()
    }
  }, [renderer, active])

  if (!enabled) return undefined
  function zoomBy(delta: number) {
    const view = mapInstanceRef.current?.getView()
    const zoom = view?.getZoom()
    if (!view || zoom == null) return
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250
    view.animate({ zoom: view.getConstrainedZoom(zoom + delta), duration })
  }
  return {
    active, visible: active && visible, interactive: active && interactive,
    container, renderer: active ? renderer : null, tileHealth, loading, loadingRef, vectorMap: !!globeTemplate,
    failed: mode === 'failed',
    counties, countyError: counties && countyError,
    zoomIn: active ? () => renderer?.zoomIn() : () => zoomBy(1),
    zoomOut: active ? () => renderer?.zoomOut() : () => zoomBy(-1),
    classic: () => setMode('classic'),
    world() {
      if (!map.camera) return
      setMode('auto')
      const latitude = Math.max(-55, Math.min(55, map.camera.latitude))
      map.moveCamera({ ...map.camera, latitude, zoom: 2 })
    },
  }
}
