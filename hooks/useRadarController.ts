'use client'

import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { NWSAlertDetail } from '@/lib/services/nws-alerts-service'
import type {
  RadarFeatureCollection,
  RadarFrame,
  RadarMetadata,
  RadarPreset,
  RadarShareLayerState,
  RadarStormReport,
  RadarTilePreferences,
} from '@/lib/radar'
import {
  formatRadarFrameAgeLabel,
  isRadarForecastFrame,
  isRadarFrameDelayed,
} from '@/lib/radar'
import { warningFrameMessage } from '@/lib/radar/warning-window'
import { formatLocationTime } from '@/lib/format-location-time'
import type { RadarTileHealth } from '@/lib/radar/radar-tile-recovery'
import { useRadarMapEngine, type RadarCoordinates } from '@/hooks/useRadarMapEngine'
import { useRadarObservation } from '@/hooks/useRadarObservation'
import { useRadarFlashes } from '@/hooks/useRadarFlashes'
import { useRadarMeasure } from '@/hooks/useRadarMeasure'
import { useRadarGlobe, type RadarGlobeState } from '@/hooks/useRadarGlobe'
import { useRadarGeography } from '@/hooks/useRadarGeography'
import { useRadarNowcast } from '@/hooks/useRadarNowcast'
import { useRadarOverlayLoader } from '@/hooks/useRadarOverlayLoader'
import { useRadarUrlSnapshot, useRadarUrlState } from '@/hooks/useRadarUrlState'
import type { RadarNowcastSnapshot } from '@/lib/radar/radar-nowcast'

export interface UseRadarControllerProps {
  national?: boolean
  selectedWarning?: NWSAlertDetail | null
  latitude?: number
  longitude?: number
  markerLocation?: RadarCoordinates | null
  locationName?: string
  /** IANA timezone for location-local "updated" labels. */
  timeZone?: string
  displayMode?: 'full-page' | 'widget'
  onLocationSearch?: (location: string) => void
  searchError?: string
  shareConfig?: {
    title: string
    text: string
    url: string
  }
}

export type UseRadarControllerResult = {
  globe?: RadarGlobeState
  mapRef: RefObject<HTMLDivElement | null>
  showRadarArea: (area: 'local' | 'regional' | 'national') => void
  isFullPage: boolean
  isWidget: boolean
  observations?: ReturnType<typeof useRadarObservation | typeof useRadarFlashes>[]
  measure?: ReturnType<typeof useRadarMeasure>
  geography: ReturnType<typeof useRadarGeography>
  tilePreferences: RadarTilePreferences
  locationName?: string
  onLocationSearch?: (location: string) => void
  searchError?: string
  shareConfig?: {
    title: string
    text: string
    url: string
  }
  metadata: RadarMetadata | null
  nowcast: RadarNowcastSnapshot | null
  effectiveTimeZone?: string
  frames: RadarFrame[]
  metadataError: string | null
  tileHealth: RadarTileHealth
  isFrameLoading: boolean
  skippedFrame?: number
  updatedLabel: string | null
  activeLayers: RadarShareLayerState
  layerSheetOpen: boolean
  setLayerSheetOpen: (open: boolean) => void
  opacity: number
  setOpacity: (opacity: number) => void
  setTilePreferences: (preferences: RadarTilePreferences) => void
  warningMessage: string | null
  alertsGeoJson: RadarFeatureCollection | null
  spcGeoJson: RadarFeatureCollection | null
  stormReports: RadarStormReport[]
  inspector: { title: string; body: string; link?: string | null } | null
  setInspector: (inspector: { title: string; body: string; link?: string | null } | null) => void
  activePreset: RadarPreset
  frameIndex: number
  isPlaying: boolean
  isLiveFrame: boolean
  isForecastFrame: boolean
  isLatestFrameDelayed: boolean
  hasForecastFrames: boolean
  observedFrameCount: number
  latestObservedIndex: number
  relativeTime: string
  suspendUrlSync: () => void
  speed: 0.5 | 1 | 2
  setSpeed: (speed: 0.5 | 1 | 2) => void
  handleLayersChange: (layers: RadarShareLayerState) => void
  handlePresetChange: (preset: RadarPreset) => void
  handlePlayPause: () => void
  handleSkipToStart: () => void
  handleSkipToEnd: () => void
  handleFrameChange: (index: number) => void
  handleLiveTap: () => void
}

export function useRadarController({
  national,
  selectedWarning,
  latitude,
  longitude,
  markerLocation,
  locationName,
  timeZone,
  displayMode = 'full-page',
  onLocationSearch,
  searchError,
  shareConfig,
}: UseRadarControllerProps): UseRadarControllerResult {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [])

  const isFullPage = displayMode === 'full-page'
  const isWidget = displayMode === 'widget'

  const parsedUrlStateRef = useRadarUrlSnapshot()

  const map = useRadarMapEngine({
    national,
    selectedWarning,
    latitude,
    longitude,
    markerLocation,
    locationName,
    isFullPage,
    parsedUrlStateRef,
  })

  const overlay = useRadarOverlayLoader({
    national,
    now,
    latitude,
    longitude,
    isFullPage,
    isWidget,
    parsedUrlStateRef,
    mapInstanceRef: map.mapInstanceRef,
    radarLayerRef: map.radarLayerRef,
    coverageLayerRef: map.coverageLayerRef,
  })

  const measure = useRadarMeasure(map.mapInstanceRef, markerLocation)
  const geography = useRadarGeography(
    map.mapInstanceRef, isFullPage, overlay.tilePreferences, selectedWarning ? null : markerLocation, locationName,
  )

  const nowcast = useRadarNowcast({
    latitude,
    longitude,
    enabled: isFullPage && !isWidget && !national && !selectedWarning,
  })
  const effectiveTimeZone = timeZone || nowcast?.timezone || undefined

  const frames = overlay.frames ?? []
  const currentFrame = frames[overlay.frameIndex]
  const warningMessage = selectedWarning
    ? warningFrameMessage(selectedWarning, currentFrame?.timestamp ?? now, now)
    : null
  const { mapInstanceRef, setInspector } = map
  useEffect(() => {
    if (!selectedWarning) return
    for (const layer of mapInstanceRef.current?.getLayers().getArray() ?? []) {
      if (layer.get('name') === 'selectedWarning') layer.setVisible(!warningMessage)
    }
  }, [mapInstanceRef, warningMessage, selectedWarning])
  const inspectedId = map.inspector?.warningId
  useEffect(() => {
    if (!inspectedId) return
    if (selectedWarning?.id === inspectedId && selectedWarning.geometry && !warningMessage) return
    if (overlay.activeLayers.alerts && overlay.alertsGeoJson?.features.some(
      feature => feature.geometry && feature.properties?.id === inspectedId,
    )) return
    setInspector(previous => previous?.warningId === inspectedId ? null : previous)
  }, [inspectedId, selectedWarning, warningMessage, overlay.activeLayers.alerts, overlay.alertsGeoJson, setInspector])

  let latestObservedFrame: RadarFrame | undefined
  let latestObservedIndex = Math.max(0, frames.length - 1)
  let observedFrameCount = 0
  for (let i = 0; i < frames.length; i += 1) {
    if (!isRadarForecastFrame(frames[i])) {
      latestObservedFrame = frames[i]
      latestObservedIndex = i
      observedFrameCount += 1
    }
  }
  const isForecastFrame = isRadarForecastFrame(currentFrame)
  const satellite = useRadarObservation('satellite', mapInstanceRef, map.camera, currentFrame?.timestamp ?? null, isForecastFrame)
  const lightning = useRadarObservation('lightning', mapInstanceRef, map.camera, currentFrame?.timestamp ?? null, isForecastFrame)
  const flashes = useRadarFlashes(mapInstanceRef, currentFrame?.timestamp ?? null, isForecastFrame)
  // Detailed observations, measurements and warning links retain the classic map.
  const canShowGlobe = process.env.NEXT_PUBLIC_RADAR_GLOBE === 'true' && isFullPage
    && !selectedWarning && !satellite.enabled && !lightning.enabled && !flashes.enabled
    && !measure.picking && !measure.distance && !measure.spacing
    && (!overlay.tilePreferences.basemap || overlay.tilePreferences.basemap === 'light')
  const globe = useRadarGlobe(canShowGlobe, map, overlay, markerLocation, geography.vectorTiles, locationName)
  const url = useRadarUrlState({
    isFullPage,
    metadata: overlay.metadata,
    frames: overlay.frames,
    activeLayers: overlay.activeLayers,
    tilePreferences: overlay.tilePreferences,
    camera: map.camera,
    shareUrl: shareConfig?.url,
    frameIndex: overlay.frameIndex,
    setFrameIndex: overlay.setFrameIndex,
    isPlaying: overlay.isPlaying,
    setIsPlaying: overlay.setIsPlaying,
    frameIndexRef: overlay.frameIndexRef,
    isFrameLoadingRef: globe?.renderer ? globe.loadingRef : overlay.isFrameLoadingRef,
  })

  const isLiveFrame = latestObservedFrame
    ? currentFrame === latestObservedFrame
    : (currentFrame?.isLive ?? false)
  const isLatestFrameDelayed = isRadarFrameDelayed(latestObservedFrame ?? currentFrame, now)
  const hasForecastFrames = frames.some(isRadarForecastFrame)
  const updatedLabel = overlay.metadata?.generatedAt
    ? formatLocationTime(overlay.metadata.generatedAt, effectiveTimeZone)
    : null

  return {
    globe,
    mapRef: map.mapRef,
    showRadarArea(area) {
      // The fitted US extent may itself fall below the globe threshold on a phone.
      if (area === 'national') globe?.classic()
      map.showRadarArea(area)
    },
    isFullPage,
    isWidget,
    geography: globe?.active ? {
      ...geography, countyError: globe.countyError,
      fallback: geography.vectorTiles ? !globe.vectorMap : geography.fallback,
    } : geography,
    measure,
    observations: [satellite, lightning, flashes],
    tilePreferences: overlay.tilePreferences,
    locationName,
    onLocationSearch,
    searchError,
    shareConfig: shareConfig && url.shareUrl ? { ...shareConfig, url: url.shareUrl } : shareConfig,
    metadata: overlay.metadata,
    nowcast,
    effectiveTimeZone,
    frames,
    metadataError: overlay.metadataError,
    tileHealth: globe?.renderer ? globe.tileHealth : overlay.tileHealth,
    isFrameLoading: globe?.renderer ? globe.loading : overlay.isFrameLoading ?? false,
    skippedFrame: url.skippedFrame,
    updatedLabel,
    activeLayers: overlay.activeLayers,
    layerSheetOpen: overlay.layerSheetOpen,
    setLayerSheetOpen: overlay.setLayerSheetOpen,
    opacity: overlay.opacity,
    setOpacity: overlay.setOpacity,
    setTilePreferences: overlay.setTilePreferences,
    warningMessage: warningMessage ?? (overlay.activeLayers.alerts ? overlay.alertNotice : null),
    alertsGeoJson: overlay.alertsGeoJson,
    spcGeoJson: overlay.spcGeoJson,
    stormReports: overlay.stormReports,
    inspector: map.inspector,
    setInspector: map.setInspector,
    activePreset: overlay.activePreset,
    frameIndex: overlay.frameIndex,
    isPlaying: overlay.isPlaying,
    isLiveFrame,
    isForecastFrame,
    isLatestFrameDelayed,
    hasForecastFrames,
    observedFrameCount: observedFrameCount > 0 ? observedFrameCount : frames.length,
    latestObservedIndex,
    relativeTime: formatRadarFrameAgeLabel(currentFrame, now),
    suspendUrlSync: url.suspendUrlSync,
    speed: url.speed,
    setSpeed: url.setSpeed,
    handleLayersChange: overlay.handleLayersChange,
    handlePresetChange: overlay.handlePresetChange,
    handlePlayPause: url.handlePlayPause,
    handleSkipToStart: url.handleSkipToStart,
    handleSkipToEnd: url.handleSkipToEnd,
    handleFrameChange: url.handleFrameChange,
    handleLiveTap: url.handleLiveTap,
  }
}
