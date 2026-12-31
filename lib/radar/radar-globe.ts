import { Map as GlobeMap, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { FULL_GLOBE_ZOOM, GLOBE_ZOOM_LIMIT, HAS_CARTO_KEY, OSM_TILE_URL } from '@/components/radar-v2/radar-constants'
import { cartoVoyagerTileUrls } from '@/lib/maps/carto-basemap'
import { RADAR_MAP } from './radar-geography'
import { HRRR_BOUNDS } from './hrrr/coverage'
import { createGlobeGeography, FIRST_REFERENCE_LAYER } from './globe-geography'
import type { RadarCamera, RadarCenter } from './radar-camera'
import type { RadarTileHealth } from './radar-tile-recovery'
import type { ErrorEvent, ExpressionSpecification, GeoJSONSource, RasterTileSource, Tile } from 'maplibre-gl'
import type { RadarFeatureCollection, RadarStormReport } from './radar-overlay-client'
import type { RadarShareLayerState } from './radar-url-state'

interface GlobeOptions {
  container: HTMLDivElement
  center: [number, number]
  zoom: number
  onReady: (globe: RadarGlobe) => void
  onError: () => void
  onGeographyError: () => void
  onCountyError: () => void
  markerName?: string
  getPadding: () => number[] | undefined
  marker?: RadarCenter | null
  onMove: (camera: RadarCamera) => void
  onLoading: (loading: boolean) => void
  onTileHealth: (health: RadarTileHealth) => void
  onInspect: (properties: Record<string, unknown> | null) => void
}

export interface RadarGrid {
  radarTemplate: string
  tileSize: number
  isIemFrame: boolean
}

export interface RadarGlobe {
  updateGeography: ReturnType<typeof createGlobeGeography>
  updateTiles: (radar: RadarGrid | null, coverage: string | null, coverageSize: number, opacity: number) => void
  updateOverlays: (layers: RadarShareLayerState, alerts: RadarFeatureCollection | null,
    outlook: RadarFeatureCollection | null, reports: RadarStormReport[]) => void
  onFirstPaint: (callback: () => void) => () => void
  zoomIn: () => void
  zoomOut: () => void
}

function polygons(collection: RadarFeatureCollection | null): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: (collection?.features ?? []).flatMap(({ geometry, properties }) => {
      if (!geometry || typeof geometry !== 'object' || !('type' in geometry)
        || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) return []
      return [{ type: 'Feature', geometry: geometry as GeoJSON.Geometry, properties: properties ?? {} }]
    }),
  }
}

function trackRasterFailures(map: GlobeMap, options: GlobeOptions): (id: string) => void {
  // MapLibre also emits "error" for individual raster requests. Retry just
  // that tile once, and only abandon a layer if multiple tiles stay down.
  const failures = new Map<string, { source: string; timer?: number; unavailable: boolean }>()
  let retryingRadar = false
  function publishHealth() {
    const radar = [...failures.values()].filter(item => item.source === 'precip')
    retryingRadar = radar.some(item => !item.unavailable)
    options.onTileHealth(retryingRadar ? 'retrying' : radar.length ? 'unavailable' : 'healthy')
  }

  function forget(key: string) {
    const failure = failures.get(key)
    if (!failure) return
    window.clearTimeout(failure.timer)
    failures.delete(key)
    publishHealth()
  }

  map.on('error', event => {
    // The generic error type omits the tile manager's extra event fields.
    const { sourceId, tile } = event as ErrorEvent & { sourceId?: string; tile?: Tile }
    if (sourceId === 'counties') {
      options.onCountyError()
      return
    }
    if (sourceId === 'geography') {
      options.onGeographyError()
      return
    }
    if (!sourceId || !tile || !['base', 'precip', 'coverage'].includes(sourceId)) {
      options.onError()
      return
    }
    reportTileFailure(sourceId, tile)
  })

  function reportTileFailure(sourceId: string, tile: Tile) {
    const coord = tile.tileID.canonical
    const key = sourceId + ':' + coord.key
    const failure = failures.get(key)
    if (failure) {
      if (failure.timer != null) return
      failure.unavailable = true
      if ([...failures.values()].filter(item => item.source === sourceId && item.unavailable).length >= 2) {
        options.onError()
        return
      }
    } else {
      const timer = window.setTimeout(() => {
        const current = failures.get(key)
        if (!current) return
        current.timer = undefined
        map.refreshTiles(sourceId, [coord])
      }, 1000)
      failures.set(key, { source: sourceId, timer, unavailable: false })
    }
    publishHealth()
  }

  map.on('sourcedata', ({ sourceId, coord, tile, isSourceLoaded }) => {
    // MapLibre reports HTTP 404 through sourcedata instead of error. A
    // missing weather tile must not clear the failure for its own retry.
    if (sourceId === 'counties' && tile?.state === 'loaded' && !tile.latestFeatureIndex) {
      options.onCountyError()
    } else if (tile?.state === 'errored' && (sourceId === 'precip' || sourceId === 'coverage')) {
      reportTileFailure(sourceId, tile)
    } else if (coord) {
      forget(sourceId + ':' + coord.canonical.key)
      // Optional geography can delay map-wide idle indefinitely. A completed
      // precipitation source is enough for playback, except during a retry.
      if (sourceId === 'precip' && tile?.state === 'loaded' && isSourceLoaded) {
        options.onLoading(retryingRadar)
      }
    }
  })
  // An errored tile still counts as idle in MapLibre. Let the player's
  // existing frame timeout bound the wait for recovery during playback.
  map.on('idle', () => options.onLoading(retryingRadar))
  map.on('moveend', () => {
    for (const [key, { source }] of failures) {
      const layer = map.getSource<RasterTileSource>(source)
      if (!layer || !map.coveringTiles(layer).some(id => key === source + ':' + id.canonical.key)) forget(key)
    }
  })
  map.on('remove', () => {
    for (const failure of failures.values()) window.clearTimeout(failure.timer)
    failures.clear()
  })

  // A retry belongs to one frame. Never refresh its replacement.
  return function clearSource(id: string) {
    for (const [key, failure] of failures) if (failure.source === id) forget(key)
  }
}

// MapLibre uses a 512px world at z0. Shared radar URLs use the 256px OpenLayers scale.
export function createRadarGlobe(options: GlobeOptions): () => void {
  const { container, onError, onInspect } = options
  // Give Turbopack a static asset path. MapLibre normally resolves a sibling worker at runtime.
  setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href)
  const map = new GlobeMap({
    container,
    center: options.center,
    zoom: options.zoom - 1,
    minZoom: 0,
    maxZoom: 5,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    dragRotate: false,
    pitchWithRotate: false,
    maxPitch: 0,
    attributionControl: false,
    style: {
      version: 8,
      projection: {
        type: ['interpolate', ['linear'], ['zoom'],
          FULL_GLOBE_ZOOM - 1, 'vertical-perspective',
          GLOBE_ZOOM_LIMIT - 1, 'mercator',
        ],
      },
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sky: { 'sky-color': '#030712', 'horizon-color': '#a9d3ff', 'atmosphere-blend': 0.85 },
      sources: { base: { type: 'raster', tiles: HAS_CARTO_KEY ? cartoVoyagerTileUrls() : [OSM_TILE_URL], tileSize: 256 } },
      layers: [{ id: 'basemap', type: 'raster', source: 'base' }],
    },
  })

  // Match the local map's padded center near the handoff. At world scale
  // the whole planet stays centered in the viewport.
  function paddingFor(zoom: number) {
    const [top = 0, , bottom = 0] = options.getPadding() ?? []
    const weight = Math.max(0, Math.min(1, zoom - (FULL_GLOBE_ZOOM - 2)))
    return { top: weight * top, bottom: weight * bottom }
  }
  map.setPadding(paddingFor(map.getZoom()))
  function zoomBy(delta: number) {
    const zoom = map.getZoom() + delta
    map.easeTo({ zoom, padding: paddingFor(zoom) })
  }
  const clearFailures = trackRasterFailures(map, options)
  map.on('webglcontextlost', onError)
  map.on('moveend', () => {
    const zoom = map.getZoom() + 1
    let center = map.getCenter()
    if (zoom >= GLOBE_ZOOM_LIMIT) {
      // Native gestures keep their starting padding. At the Mercator handoff,
      // read the point beneath the local map's current padded center so the
      // gesture stays anchored even if the header or playback dock resized.
      const [top = 0, right = 0, bottom = 0, left = 0] = options.getPadding() ?? []
      center = map.unproject([
        (container.clientWidth + left - right) / 2,
        (container.clientHeight + top - bottom) / 2,
      ])
    }
    const { lng, lat } = center.wrap()
    options.onMove({ longitude: lng, latitude: lat, zoom })
  })
  map.on('click', ({ point }) => {
    const feature = map.queryRenderedFeatures(point).find(item => ['alerts', 'outlook', 'reports'].includes(item.source))
    onInspect(feature?.properties ?? null)
  })

  function updateRaster(id: string, url: string | null, size: number, opacity: number, forecast = false) {
    let source = map.getSource<RasterTileSource>(id)
    if (!url || source?.tiles?.[0] !== url) clearFailures(id)
    // setTiles preserves source bounds. Restore global coverage for observations
    // even when the two products use the same tile size.
    if (source && (source.tileSize !== size || Boolean(source.serialize().bounds) !== forecast)) {
      map.removeLayer(id)
      map.removeSource(id)
      source = undefined
    }
    if (!url) {
      if (source) map.setLayoutProperty(id, 'visibility', 'none')
      return
    }
    if (id === 'precip' && source?.tiles?.[0] !== url) options.onLoading(true)
    if (!source) {
      map.addSource(id, {
        type: 'raster', tiles: [url], tileSize: size, maxzoom: 7,
        ...(forecast && { bounds: [...HRRR_BOUNDS] }),
      })
      const before = map.getLayer(FIRST_REFERENCE_LAYER) ? FIRST_REFERENCE_LAYER : 'reports'
      map.addLayer({
        id, source: id, type: 'raster',
        paint: { 'raster-opacity': opacity, 'raster-fade-duration': 0 },
      }, id === 'coverage' && map.getLayer('precip') ? 'precip' : before)
    } else {
      if (source.tiles?.[0] !== url) source.setTiles([url])
      map.setPaintProperty(id, 'raster-opacity', opacity)
      map.setLayoutProperty(id, 'visibility', 'visible')
    }
  }

  function setFeatures(id: string, data: GeoJSON.FeatureCollection) {
    map.getSource<GeoJSONSource>(id)?.setData(data)
  }

  const globe: RadarGlobe = {
    updateGeography: createGlobeGeography(map, options.onGeographyError),
    updateTiles(radar, coverage, coverageSize, opacity) {
      updateRaster('coverage', coverage, coverageSize, 0.45)
      updateRaster('precip', radar?.radarTemplate ?? null, radar?.tileSize ?? coverageSize, opacity, radar?.isIemFrame)
      if (!radar) options.onLoading(false)
    },
    updateOverlays(layers, alerts, outlook, reports) {
      setFeatures('alerts', polygons(layers.alerts ? alerts : null))
      setFeatures('outlook', polygons(layers.spc ? outlook : null))
      setFeatures('reports', {
        type: 'FeatureCollection',
        features: layers.stormReports ? reports.flatMap(({ lat, lon, ...properties }) =>
          lat == null || lon == null ? [] : [{
            type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties,
          }]) : [],
      })
    },
    onFirstPaint(callback) {
      map.once('idle', callback)
      return () => { map.off('idle', callback) }
    },
    zoomIn: () => zoomBy(1),
    zoomOut: () => zoomBy(-1),
  }

  map.once('load', () => {
    for (const id of ['reports', 'outlook', 'alerts', 'marker']) {
      map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    }
    map.addLayer({
      id: 'reports', source: 'reports', type: 'circle',
      paint: {
        'circle-color': ['match', ['get', 'category'], 'tornado', '#ef4444', 'hail', '#a855f7', '#38bdf8'],
        'circle-radius': 6, 'circle-stroke-width': 1, 'circle-stroke-color': '#020617',
      },
    })
    map.addLayer({
      id: 'outlook', source: 'outlook', type: 'fill',
      paint: { 'fill-color': ['to-color', ['get', 'fill'], '#facc15'], 'fill-opacity': 0.4 },
    })
    map.addLayer({
      id: 'outlook-border', source: 'outlook', type: 'line',
      paint: { 'line-color': ['to-color', ['get', 'stroke'], '#fef08a'], 'line-width': 2 },
    })
    const severity: ExpressionSpecification = [
      'match', ['get', 'severity'], 'Extreme', '#dc2626', 'Severe', '#ea580c', 'Moderate', '#ca8a04', '#2563eb',
    ]
    map.addLayer({ id: 'alerts', source: 'alerts', type: 'fill', paint: { 'fill-color': severity, 'fill-opacity': 0.2 } })
    map.addLayer({ id: 'alerts-border', source: 'alerts', type: 'line', paint: { 'line-color': severity, 'line-width': 2 } })
    if (options.marker) {
      const { latitude, longitude } = options.marker
      setFeatures('marker', {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [longitude, latitude] }, properties: {} }],
      })
      map.addLayer({
        id: 'marker', source: 'marker', type: 'circle',
        paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': RADAR_MAP.pinRing, 'circle-stroke-width': 2.5 },
      })
      map.addLayer({
        id: 'marker-dot', source: 'marker', type: 'circle',
        paint: { 'circle-radius': 3, 'circle-color': RADAR_MAP.pin },
      })
      const label = options.markerName?.split(',')[0].trim()
      if (label && label.length <= 36 && /\p{L}/u.test(label)) {
        map.addLayer({
          id: 'marker-name', source: 'marker', type: 'symbol',
          layout: {
            visibility: 'none', 'text-field': label, 'text-font': ['Noto Sans Bold'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 1, 12, 3, 17],
            'text-offset': [0, -1.4], 'text-padding': 20,
          },
          paint: { 'text-color': RADAR_MAP.label, 'text-halo-color': '#fff', 'text-halo-width': 2 },
        })
      }
    }
    options.onReady(globe)
  })
  return () => map.remove()
}
