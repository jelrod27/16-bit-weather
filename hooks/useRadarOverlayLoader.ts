'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type RefObject } from 'react'
import type {
  ParsedRadarUrlState,
  RadarFeatureCollection,
  RadarFrame,
  RadarMetadata,
  RadarPreset,
  RadarShareLayerState,
  RadarStormReport,
  RadarTilePreferences,
} from '@/lib/radar'
import {
  HRRR_RECOVERY_SECONDS,
  getDefaultLayersForRegion,
  getPresetLayers,
  fetchRadarOverlaySnapshot,
  initialRadarRefreshState,
  isRadarForecastFrame,
  reduceRadarRefreshState,
  shouldAutoplayRadar,
} from '@/lib/radar'
import { hrrrTileIntersectsCoverage } from '@/lib/radar/hrrr/coverage'
import {
  buildIemHrrrTileTemplate,
  IEM_HRRR_MAX_NATIVE_ZOOM,
  IEM_HRRR_PLAYBACK_ZOOM,
  IEM_HRRR_TILE_SIZE,
  isIemHrrrTilePath,
} from '@/lib/radar/hrrr'
import {
  buildRainViewerCoverageTileTemplate,
  buildRainViewerRadarTileTemplate,
  RAINVIEWER_MAX_NATIVE_ZOOM,
  RAINVIEWER_TILE_COLOR_PARAM,
} from '@/lib/radar/rainviewer'
import {
  MANIFEST_REFRESH_MS,
  RADAR_OVERLAY_REFRESH_MS,
} from '@/components/radar-v2/radar-constants'
import { warningFrameMessage } from '@/lib/radar/warning-window'
import { alertStyle, spcStyle, stormReportStyle } from '@/components/radar-v2/radar-styles'
import { useRadarTileHealth } from '@/hooks/useRadarTileHealth'
import type { RadarGrid } from '@/lib/radar/radar-globe'
import type { RadarTileHealth } from '@/lib/radar/radar-tile-recovery'

import type Map from 'ol/Map'
import type { TileSourceEvent } from 'ol/source/Tile'
import TileState from 'ol/TileState'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import XYZ from 'ol/source/XYZ'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import GeoJSON from 'ol/format/GeoJSON'
import { fromLonLat } from 'ol/proj'

// Filter after OpenLayers wraps the longitude. The same check applies to
// next-frame preloads and survives setUrl() as the forecast advances.
class HrrrSource extends XYZ {
  override getTileCoordForTileUrlFunction(...args: Parameters<XYZ['getTileCoordForTileUrlFunction']>) {
    const coord = super.getTileCoordForTileUrlFunction(...args)
    return coord && hrrrTileIntersectsCoverage(coord[0], coord[1], coord[2]) ? coord : null
  }
}

// Bound speculative work even on large displays and during pans.
const MAX_FORECAST_TILES_AHEAD = 18

export interface UseRadarOverlayLoaderProps {
  national?: boolean
  now?: number
  latitude?: number
  longitude?: number
  isFullPage: boolean
  isWidget: boolean
  parsedUrlStateRef: RefObject<ParsedRadarUrlState>
  mapInstanceRef: RefObject<Map | null>
  radarLayerRef: RefObject<TileLayer<XYZ> | null>
  coverageLayerRef: RefObject<TileLayer<XYZ> | null>
}

export interface UseRadarOverlayLoaderResult {
  metadata: RadarMetadata | null
  frames: RadarFrame[]
  metadataError: string | null
  tileHealth: RadarTileHealth
  isFrameLoading: boolean
  isFrameLoadingRef: { current: boolean }
  activeLayers: RadarShareLayerState
  layerSheetOpen: boolean
  setLayerSheetOpen: (open: boolean) => void
  opacity: number
  setOpacity: (opacity: number) => void
  tilePreferences: RadarTilePreferences
  setTilePreferences: (preferences: RadarTilePreferences) => void
  alertNotice: string | null
  alertsGeoJson: RadarFeatureCollection | null
  spcGeoJson: RadarFeatureCollection | null
  stormReports: RadarStormReport[]
  activePreset: RadarPreset
  frameIndex: number
  setFrameIndex: (index: number) => void
  isPlaying: boolean
  setIsPlaying: (value: boolean | ((current: boolean) => boolean)) => void
  frameIndexRef: { current: number }
  handleLayersChange: (layers: RadarShareLayerState) => void
  handlePresetChange: (preset: RadarPreset) => void
}

function inferPreset(layers: RadarShareLayerState): RadarPreset {
  if (layers.spc && layers.precipitation && !layers.alerts && !layers.stormReports) return 'outlook'
  if (layers.alerts && layers.stormReports && layers.precipitation) return 'severe'
  return 'radar'
}

function getRadarTileFetchKey(preferences: RadarTilePreferences, tileSize: number): string {
  return `${tileSize}:${preferences.smooth}:${preferences.snow}`
}

export function radarTileGrid(tilePath: string, metadata: RadarMetadata, tilePreferences: RadarTilePreferences): RadarGrid {
  const isIemFrame = isIemHrrrTilePath(tilePath)
  const tileSize = isIemFrame ? IEM_HRRR_TILE_SIZE : metadata.rainviewer.tileSize

  const radarTemplate = isIemFrame
    ? buildIemHrrrTileTemplate(tilePath, { snow: tilePreferences.snow })
    : buildRainViewerRadarTileTemplate(
        metadata.rainviewer.host,
        tilePath,
        {
          size: metadata.rainviewer.tileSize,
          colorScheme: RAINVIEWER_TILE_COLOR_PARAM,
          smooth: tilePreferences.smooth,
          snow: tilePreferences.snow,
        },
      )
  return { radarTemplate, tileSize, isIemFrame }
}

export function useRadarOverlayLoader({
  national,
  now = Date.now(),
  latitude,
  longitude,
  isFullPage,
  isWidget,
  parsedUrlStateRef,
  mapInstanceRef,
  radarLayerRef,
  coverageLayerRef,
}: UseRadarOverlayLoaderProps): UseRadarOverlayLoaderResult {
  const [isMounted, setIsMounted] = useState(false)
  const [{ metadata, error: metadataError }, dispatchMetadata] = useReducer(
    reduceRadarRefreshState,
    initialRadarRefreshState,
  )
  const [activeLayers, setActiveLayers] = useState<RadarShareLayerState>(() => parsedUrlStateRef.current.layers)
  const [tilePreferences, setTilePreferences] = useState<RadarTilePreferences>(() => parsedUrlStateRef.current.tilePreferences)
  const [activePreset, setActivePreset] = useState<RadarPreset>('radar')
  const [opacity, setOpacity] = useState(0.92)
  const [layerSheetOpen, setLayerSheetOpen] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [frameIndex, setFrameIndex] = useState(0)
  const [alertFailure, setAlertFailure] = useState(false)
  const [alertsGeoJson, setAlertsGeoJson] = useState<RadarFeatureCollection | null>(null)
  const [spcGeoJson, setSpcGeoJson] = useState<RadarFeatureCollection | null>(null)
  const [stormReports, setStormReports] = useState<RadarStormReport[]>([])
  const [radarSource, setRadarSource] = useState<XYZ | null>(null)
  const [isFrameLoading, setIsFrameLoading] = useState(false)
  const isFrameLoadingRef = useRef(false)
  const layerAttachedRef = useRef(false)
  const hasMetadata = metadata != null
  const tileHealth = useRadarTileHealth(radarSource, mapInstanceRef.current, activeLayers.precipitation && hasMetadata)

  useEffect(() => {
    const updateLoading = (next: boolean) => {
      isFrameLoadingRef.current = next
      setIsFrameLoading(next)
    }

    if (!radarSource || !activeLayers.precipitation || !hasMetadata) {
      updateLoading(false)
      return
    }

    const pendingKeys = new Set<string>()
    const syncSourceChange = () => {
      pendingKeys.clear()
      updateLoading(false)
    }
    const handleTileStart = (event: { tile?: { key?: string; getKey?: () => string } }) => {
      const tile = event.tile
      if (!tile || tile.key !== radarSource.getKey() || typeof tile.getKey !== 'function') return
      pendingKeys.add(tile.getKey())
      updateLoading(true)
    }
    const handleTileFinish = (event: { tile?: { getKey?: () => string } }) => {
      const tile = event.tile
      if (!tile || typeof tile.getKey !== 'function') return
      if (pendingKeys.delete(tile.getKey()) && pendingKeys.size === 0) {
        updateLoading(false)
      }
    }

    radarSource.on('tileloadstart', handleTileStart as never)
    radarSource.on('tileloadend', handleTileFinish as never)
    radarSource.on('tileloaderror', handleTileFinish as never)
    radarSource.on('change', syncSourceChange)

    return () => {
      pendingKeys.clear()
      updateLoading(false)
      radarSource.un('tileloadstart', handleTileStart as never)
      radarSource.un('tileloadend', handleTileFinish as never)
      radarSource.un('tileloaderror', handleTileFinish as never)
      radarSource.un('change', syncSourceChange)
    }
  }, [radarSource, activeLayers.precipitation, hasMetadata])

  useEffect(() => {
    const map = mapInstanceRef.current
    const layer = radarLayerRef.current
    if (!map || !layer || !radarSource) return
    // The health and loading hooks' effects run first. Fast image failures on
    // both initial attach and RainViewer <-> HRRR source swaps must not fire
    // before their listeners are attached to the committed radarSource.
    if (layer.getSource() !== radarSource) {
      layer.setSource(radarSource)
    }
    if (!layerAttachedRef.current) {
      map.addLayer(layer)
      layerAttachedRef.current = true
    }
  }, [radarSource, mapInstanceRef, radarLayerRef])

  useEffect(() => {
    const mapRefCurrent = mapInstanceRef
    const layerRefCurrent = radarLayerRef
    return () => {
      const map = mapRefCurrent.current
      const layer = layerRefCurrent.current
      if (layerAttachedRef.current && map && layer) {
        map.removeLayer(layer)
      }
      layerAttachedRef.current = false
    }
  }, [mapInstanceRef, radarLayerRef])

  const urlStateInitializedRef = useRef(false)
  const frameIndexRef = useRef(0)
  const lastRadarTileFetchRef = useRef<string | null>(null)
  const lastRadarGridRef = useRef<string | null>(null)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  const frames = metadata?.frames ?? []
  const currentFrame = frames[frameIndex]
  const nextPath = frames[frameIndex + 1]?.tilePath

  useEffect(() => {
    if (!isMounted || latitude == null || longitude == null) {
      dispatchMetadata({ type: 'reset' })
      return
    }

    const controller = new AbortController()
    dispatchMetadata({ type: 'reset' })
    let refreshTimer: number | null = null

    let recoveryAttempts = 0
    async function loadMetadata() {
      let nextRefresh = MANIFEST_REFRESH_MS
      try {
        const params = new URLSearchParams({
          lat: String(latitude),
          lon: String(longitude),
        })
        const response = await fetch(`/api/radar/metadata?${params.toString()}`, {
          signal: controller.signal,
        })
        if (!response.ok) throw new Error(`Radar metadata failed: ${response.status}`)
        const nextMetadata = (await response.json()) as RadarMetadata
        if (controller.signal.aborted) return

        // Recover quickly after a cold HRRR timeout, but do not keep polling
        // every 30 seconds through a prolonged outage.
        if (nextMetadata.refreshIntervalSeconds === HRRR_RECOVERY_SECONDS) {
          if (recoveryAttempts < 2) {
            nextRefresh = nextMetadata.refreshIntervalSeconds * 1000 * (1 + recoveryAttempts)
            recoveryAttempts++
          }
        } else {
          recoveryAttempts = 0
        }
        dispatchMetadata({ type: 'loaded', metadata: nextMetadata })

        const maxIndex = Math.max(0, nextMetadata.frames.length - 1)
        let latestObservedIndex = maxIndex
        for (let i = nextMetadata.frames.length - 1; i >= 0; i -= 1) {
          if (!isRadarForecastFrame(nextMetadata.frames[i])) {
            latestObservedIndex = i
            break
          }
        }

        if (!urlStateInitializedRef.current) {
          const parsed = parsedUrlStateRef.current
          const defaultLayers = isWidget
            ? getPresetLayers('radar')
            : parsed.explicitLayers
              ? parsed.layers
              : getDefaultLayersForRegion(nextMetadata.coverageRegion)
          setActiveLayers(defaultLayers)
          setActivePreset(inferPreset(defaultLayers))
          setTilePreferences(parsed.tilePreferences)

          const nextIndex = isWidget
            ? latestObservedIndex
            : parsed.frameIndex != null
              ? Math.min(parsed.frameIndex, maxIndex)
              : latestObservedIndex
          frameIndexRef.current = nextIndex
          setFrameIndex(nextIndex)
          urlStateInitializedRef.current = true
          const prefersReducedMotion = window.matchMedia?.(
            '(prefers-reduced-motion: reduce)',
          ).matches ?? false
          const compactViewport = window.matchMedia?.('(max-width: 639px)').matches ?? false
          setIsPlaying(
            parsed.frameIndex == null && shouldAutoplayRadar(isFullPage, prefersReducedMotion, compactViewport),
          )
        } else {
          const clampedIndex = Math.min(frameIndexRef.current, maxIndex)
          if (clampedIndex !== frameIndexRef.current) {
            frameIndexRef.current = clampedIndex
            setFrameIndex(clampedIndex)
          }
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
        console.error('[radar-v2] metadata load failed', error)
        dispatchMetadata({
          type: 'failed',
          message: 'Radar is temporarily unavailable. Try again shortly.',
        })
      } finally {
        if (isFullPage && !controller.signal.aborted) {
          refreshTimer = window.setTimeout(() => {
            void loadMetadata()
          }, nextRefresh)
        }
      }
    }

    void loadMetadata()
    return () => {
      if (refreshTimer != null) window.clearTimeout(refreshTimer)
      controller.abort()
    }
  }, [isMounted, isFullPage, isWidget, latitude, longitude, parsedUrlStateRef])

  useEffect(() => {
    if (!isMounted || latitude == null || longitude == null || !isFullPage || isWidget) return
    const resolvedLatitude = national ? null : latitude
    const resolvedLongitude = national ? null : longitude
    const controller = new AbortController()
    setAlertsGeoJson(null)
    setSpcGeoJson(null)
    setStormReports([])
    let refreshTimer: number | null = null

    async function loadOverlays() {
      try {
        const snapshot = await fetchRadarOverlaySnapshot(
          resolvedLatitude,
          resolvedLongitude,
          controller.signal,
        )

        if (controller.signal.aborted) return

        const alerts = snapshot.alerts && Array.isArray(snapshot.alerts.features) ? snapshot.alerts : null
        setAlertFailure(!alerts)
        setAlertsGeoJson(alerts)
        if (snapshot.spc !== undefined) setSpcGeoJson(snapshot.spc)
        if (snapshot.stormReports !== undefined) setStormReports(snapshot.stormReports)
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
        console.error('[radar-v2] overlay refresh failed', error)
      } finally {
        if (!controller.signal.aborted) {
          refreshTimer = window.setTimeout(() => {
            void loadOverlays()
          }, RADAR_OVERLAY_REFRESH_MS)
        }
      }
    }

    void loadOverlays()
    return () => {
      if (refreshTimer != null) window.clearTimeout(refreshTimer)
      controller.abort()
    }
  }, [isFullPage, isMounted, isWidget, latitude, longitude, national])

  const updateRadarTiles = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map || !metadata || !currentFrame?.tilePath) {
      radarLayerRef.current?.setVisible(false)
      coverageLayerRef.current?.setVisible(false)
      return
    }

    const { radarTemplate, tileSize, isIemFrame } = radarTileGrid(currentFrame.tilePath, metadata, tilePreferences)
    // Keep the paused image on screen when resuming. Switch to the smaller
    // playback grid on the next frame, then restore detail immediately on pause.
    const keepDetail = radarLayerRef.current?.getSource()?.getKey() === radarTemplate
      && lastRadarGridRef.current === 'iem-detail'
    const playback = isFullPage && isPlaying && !keepDetail
    const grid = !isIemFrame ? 'rainviewer' : playback ? 'iem-playback' : 'iem-detail'
    const maxNativeZoom = !isIemFrame ? RAINVIEWER_MAX_NATIVE_ZOOM
      : playback ? IEM_HRRR_PLAYBACK_ZOOM : IEM_HRRR_MAX_NATIVE_ZOOM
    const tileFetchKey = `${grid}:${getRadarTileFetchKey(tilePreferences, tileSize)}`
    const tileFetchChanged = lastRadarTileFetchRef.current != null
      && lastRadarTileFetchRef.current !== tileFetchKey
    const gridChanged = lastRadarGridRef.current != null && lastRadarGridRef.current !== grid
    lastRadarTileFetchRef.current = tileFetchKey
    lastRadarGridRef.current = grid

    const createRadarXyzSource = () => {
      const imageAttempts = new WeakMap<object, number>()
      const Source = isIemFrame ? HrrrSource : XYZ
      return new Source({
        url: radarTemplate,
        crossOrigin: 'anonymous',
        maxZoom: maxNativeZoom,
        tileSize,
        transition: 0,
        tileLoadFunction: (tile, src) => {
          if (!('getImage' in tile) || typeof tile.getImage !== 'function') return
          const image: unknown = tile.getImage()
          if (!(image instanceof HTMLImageElement)) return
          const attempt = imageAttempts.get(tile) ?? 0
          imageAttempts.set(tile, attempt + 1)
          // Firefox may reuse a failed decoded image for an identical URL.
          // Retry the same logical tile with a fresh browser request key.
          image.src = attempt === 0 ? src : `${src}?retry=${attempt}`
        },
      })
    }

    if (!radarLayerRef.current) {
      const nextSource = createRadarXyzSource()
      const layer = new TileLayer({
        source: nextSource,
        opacity,
        zIndex: 500,
        className: 'radar-precip-layer',
        useInterimTilesOnError: false,
      })
      layer.setVisible(activeLayers.precipitation)
      radarLayerRef.current = layer
      setRadarSource(nextSource)
    } else if (gridChanged) {
      // Commit the new grid to state first so tile-health and
      // loading listeners attach before the effect calls layer.setSource().
      const nextSource = createRadarXyzSource()
      radarLayerRef.current.setOpacity(opacity)
      radarLayerRef.current.setVisible(activeLayers.precipitation)
      setRadarSource(nextSource)
    } else {
      const source = radarLayerRef.current.getSource()
      if (source instanceof XYZ) {
        source.setUrl(radarTemplate)
        if (tileFetchChanged) {
          source.refresh()
        }
      }
      radarLayerRef.current.setOpacity(opacity)
      radarLayerRef.current.setVisible(activeLayers.precipitation)
    }

    if (tilePreferences.coverage) {
      const coverageTemplate = buildRainViewerCoverageTileTemplate(metadata.rainviewer.host, {
        size: metadata.rainviewer.tileSize,
      })
      if (!coverageLayerRef.current) {
        const layer = new TileLayer({
          source: new XYZ({
            url: coverageTemplate,
            crossOrigin: 'anonymous',
            maxZoom: RAINVIEWER_MAX_NATIVE_ZOOM,
            tileSize: metadata.rainviewer.tileSize,
            transition: 0,
          }),
          opacity: 0.45,
          zIndex: 450,
          useInterimTilesOnError: false,
        })
        coverageLayerRef.current = layer
        map.addLayer(layer)
      } else {
        const source = coverageLayerRef.current.getSource()
        if (source instanceof XYZ) {
          source.setUrl(coverageTemplate)
        }
        coverageLayerRef.current.setVisible(true)
      }
    } else if (coverageLayerRef.current) {
      coverageLayerRef.current.setVisible(false)
    }
  }, [activeLayers.precipitation, currentFrame, metadata, opacity, tilePreferences, mapInstanceRef, radarLayerRef, coverageLayerRef, isFullPage, isPlaying])

  useEffect(() => {
    // Reapply the latest frame and snow setting after a pending grid attaches.
    updateRadarTiles()
  }, [updateRadarTiles, frameIndex, radarSource])

  useEffect(() => {
    if (!isPlaying || !isFullPage || !activeLayers.precipitation || !radarSource) return
    const currentPath = currentFrame?.tilePath
    if (!currentPath || !nextPath || !isIemHrrrTilePath(currentPath) || !isIemHrrrTilePath(nextPath)) return
    const layer = radarLayerRef.current
    if (!layer || layer.getSource() !== radarSource) return
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (connection?.saveData) return

    // Only look one frame ahead on the same forecast grid. Let the current
    // tile finish first, then warm its counterpart in the browser image cache.
    const options = { snow: tilePreferences.snow }
    // A source swap can leave the previous observation grid attached for one render.
    if (radarSource.getKey() !== buildIemHrrrTileTemplate(currentPath, options)) return
    const template = buildIemHrrrTileTemplate(nextPath, options)
    const requested = new Set<string>()
    const warmNext = (tile: TileSourceEvent['tile']) => {
      if (requested.size >= MAX_FORECAST_TILES_AHEAD || tile.key !== radarSource.getKey() || document.hidden) return
      const coord = radarSource.getTileCoordForTileUrlFunction(tile.tileCoord)
      if (!coord) return
      // A cached, paused frame can have many children for one playback tile.
      const [zoom, column, row] = coord
      const z = Math.min(zoom, IEM_HRRR_PLAYBACK_ZOOM)
      const scale = 2 ** (zoom - z)
      const x = Math.floor(column / scale)
      const y = Math.floor(row / scale)
      const url = template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
      if (requested.has(url)) return
      requested.add(url)
      const image = new Image()
      image.crossOrigin = 'anonymous'
      image.fetchPriority = 'low'
      image.src = url
    }
    // On Play or resume, cached tiles won't emit another tileloadend.
    const cached = layer.getRenderer()?.getTileCache().getValues() ?? []
    for (const tile of cached) {
      if (requested.size >= MAX_FORECAST_TILES_AHEAD) break
      if (tile.getState() === TileState.LOADED) warmNext(tile)
    }
    const onLoad = ({ tile }: TileSourceEvent) => warmNext(tile)
    radarSource.on('tileloadend', onLoad)
    return () => radarSource.un('tileloadend', onLoad)
  }, [isPlaying, isFullPage, activeLayers.precipitation, radarSource, radarLayerRef, currentFrame?.tilePath, nextPath, tilePreferences.snow])

  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map) return

    const removeNamedLayer = (name: string) => {
      const existing = map.getLayers().getArray().find((layer) => layer.get('name') === name)
      if (existing) map.removeLayer(existing)
    }

    removeNamedLayer('spc')
    removeNamedLayer('spcFill')
    if (activeLayers.spc && spcGeoJson?.features?.length) {
      const source = new VectorSource({
        features: new GeoJSON().readFeatures(
          { ...spcGeoJson, features: spcGeoJson.features.filter((feature) => feature.geometry != null) },
          { featureProjection: 'EPSG:3857', dataProjection: 'EPSG:4326' },
        ),
      })
      const fill = new VectorLayer({ source, style: (feature) => spcStyle(feature, 'fill'), zIndex: 540 })
      fill.set('name', 'spcFill')
      map.addLayer(fill)
      const layer = new VectorLayer({ source, style: (feature) => spcStyle(feature, 'outline'), zIndex: 650 })
      layer.set('name', 'spc')
      map.addLayer(layer)
    }

    removeNamedLayer('stormReports')
    if (activeLayers.stormReports && stormReports.length) {
      const source = new VectorSource()
      for (const report of stormReports) {
        if (report.lat == null || report.lon == null) continue
        source.addFeature(new Feature({
          geometry: new Point(fromLonLat([report.lon, report.lat])),
          category: report.category,
          comments: report.comments,
          location: report.location,
          state: report.state,
        }))
      }
      const layer = new VectorLayer({ source, style: stormReportStyle, zIndex: 710 })
      layer.set('name', 'stormReports')
      map.addLayer(layer)
    }
  }, [activeLayers, spcGeoJson, stormReports, mapInstanceRef])

  // Keep a single source for drawing and hit detection. Only change its membership
  // when the frame crosses a validity boundary or the authoritative feed changes.
  const alertSource = useRef<VectorSource | null>(null)
  const [expiredAt, setExpiredAt] = useState(0)
  const liveMs = Math.max(now, expiredAt)
  useEffect(() => {
    if (!activeLayers.alerts || !alertsGeoJson) return
    let next = Infinity
    for (const { properties } of alertsGeoJson.features) {
      for (const value of [properties?.ends, properties?.expires]) {
        const expires = Date.parse(String(value))
        if (expires > liveMs) next = Math.min(next, expires)
      }
    }
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setExpiredAt(Date.now()), Math.min(next - Date.now(), 2_147_483_647))
    return () => clearTimeout(timer)
  }, [alertsGeoJson, activeLayers.alerts, liveMs])
  const frameMs = currentFrame?.timestamp ?? liveMs
  const visibleAlerts = useMemo(() => alertsGeoJson && ({
    ...alertsGeoJson,
    features: alertsGeoJson.features.filter(({ properties }) =>
      !warningFrameMessage(properties ?? {}, frameMs, liveMs)),
  }), [alertsGeoJson, frameMs, liveMs])
  const missingTiming = alertsGeoJson?.features.some(({ properties }) =>
    warningFrameMessage(properties ?? {}, frameMs, liveMs) === 'Warning timing unavailable.')
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !activeLayers.alerts || !alertsGeoJson?.features.some(item => item.geometry)) return
    const source = new VectorSource()
    alertSource.current = source
    const fill = new VectorLayer({ source, style: (feature) => alertStyle(feature, 'fill'), zIndex: 550 })
    fill.set('name', 'alertFill')
    const layer = new VectorLayer({ source, style: (feature) => alertStyle(feature, 'outline'), zIndex: 700 })
    layer.set('name', 'alerts')
    map.addLayer(fill)
    map.addLayer(layer)
    return () => {
      alertSource.current = null
      map.removeLayer(fill)
      map.removeLayer(layer)
    }
  }, [activeLayers.alerts, alertsGeoJson, mapInstanceRef])

  const alertFeatures = useMemo(() => {
    const features = new globalThis.Map<RadarFeatureCollection['features'][number], Feature>()
    if (activeLayers.alerts) {
      const format = new GeoJSON()
      for (const item of alertsGeoJson?.features ?? []) {
        if (item.geometry) features.set(item, format.readFeatures(item, { featureProjection: 'EPSG:3857' })[0])
      }
    }
    return features
  }, [activeLayers.alerts, alertsGeoJson])
  useEffect(() => {
    const source = alertSource.current
    if (!source) return
    const visible = new Set(visibleAlerts?.features)
    for (const [item, feature] of alertFeatures) {
      if (!feature) continue
      if (visible.has(item) && !source.hasFeature(feature)) source.addFeature(feature)
      if (!visible.has(item) && source.hasFeature(feature)) source.removeFeature(feature)
    }
  }, [alertFeatures, visibleAlerts])

  useEffect(() => {
    frameIndexRef.current = frameIndex
  }, [frameIndex])

  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !metadata) return
    const timer = window.setTimeout(() => map.updateSize(), 50)
    return () => window.clearTimeout(timer)
  }, [metadata, isWidget, mapInstanceRef])

  const handleLayersChange = useCallback((layers: RadarShareLayerState) => {
    setActiveLayers(layers)
    setActivePreset(inferPreset(layers))
  }, [])

  const handlePresetChange = useCallback((preset: RadarPreset) => {
    setActivePreset(preset)
    setActiveLayers(getPresetLayers(preset))
  }, [])

  return {
    metadata,
    frames,
    metadataError,
    tileHealth,
    isFrameLoading,
    isFrameLoadingRef,
    activeLayers,
    layerSheetOpen,
    setLayerSheetOpen,
    opacity,
    setOpacity,
    tilePreferences,
    setTilePreferences,
    alertsGeoJson: visibleAlerts,
    alertNotice: alertFailure ? 'Warning overlay unavailable.' : missingTiming ? 'Some warning times are unavailable.' : null,
    spcGeoJson,
    stormReports,
    activePreset,
    frameIndex,
    setFrameIndex,
    isPlaying,
    setIsPlaying,
    frameIndexRef,
    handleLayersChange,
    handlePresetChange,
  }
}
