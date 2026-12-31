import { Map as GlobeMap, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { HAS_CARTO_KEY, OSM_TILE_URL } from '@/components/radar-v2/radar-constants'
import { cartoVoyagerTileUrls } from '@/lib/maps/carto-basemap'
import type { RadarCamera, RadarCenter } from './radar-camera'
import type { ExpressionSpecification, GeoJSONSource, RasterTileSource } from 'maplibre-gl'
import type { FeatureCollection, Geometry } from 'geojson'
import type { RadarFeatureCollection, RadarStormReport } from './radar-overlay-client'
import type { RadarShareLayerState } from './radar-url-state'

interface GlobeOptions {
  container: HTMLDivElement
  center: [number, number]
  zoom: number
  onReady: (globe: RadarGlobe) => void
  onError: () => void
  marker?: RadarCenter | null
  onMove: (camera: RadarCamera) => void
  onLoading: (loading: boolean) => void
  onInspect: (properties: Record<string, unknown> | null) => void
}

export interface RadarGlobe {
  updateTiles: (radar: string | null, coverage: string | null, size: number, coverageSize: number, opacity: number) => void
  updateOverlays: (layers: RadarShareLayerState, alerts: RadarFeatureCollection | null,
    outlook: RadarFeatureCollection | null, reports: RadarStormReport[]) => void
  zoomIn: () => void
  zoomOut: () => void
}

function polygons(collection: RadarFeatureCollection | null): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: (collection?.features ?? []).flatMap(({ geometry, properties }) => {
      if (!geometry || typeof geometry !== 'object' || !('type' in geometry)
        || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) return []
      return [{ type: 'Feature', geometry: geometry as Geometry, properties: properties ?? {} }]
    }),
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
      projection: { type: ['interpolate', ['linear'], ['zoom'], 1.75, 'vertical-perspective', 3, 'mercator'] },
      sky: { 'sky-color': '#030b1b', 'horizon-color': '#77baff', 'atmosphere-blend': 0.85 },
      sources: { base: { type: 'raster', tiles: HAS_CARTO_KEY ? cartoVoyagerTileUrls() : [OSM_TILE_URL], tileSize: 256 } },
      layers: [{ id: 'basemap', type: 'raster', source: 'base' }],
    },
  })

  map.on('webglcontextlost', onError)
  // Restore the existing renderer and its tile recovery on any globe failure.
  map.on('error', onError)
  map.on('moveend', () => {
    const { lng, lat } = map.getCenter().wrap()
    options.onMove({ longitude: lng, latitude: lat, zoom: map.getZoom() + 1 })
  })
  map.on('idle', () => options.onLoading(false))
  map.on('click', ({ point }) => {
    const feature = map.queryRenderedFeatures(point).find(item => item.source !== 'marker')
    onInspect(feature?.properties ?? null)
  })

  function updateRaster(id: string, url: string | null, size: number, opacity: number) {
    let source = map.getSource<RasterTileSource>(id)
    // HRRR and RainViewer use different native tile sizes.
    if (source && source.tileSize !== size) {
      map.removeLayer(id)
      map.removeSource(id)
      source = undefined
    }
    if (!url) {
      if (source) map.setLayoutProperty(id, 'visibility', 'none')
      return
    }
    if (id === 'precip' && source?.tiles[0] !== url) options.onLoading(true)
    if (!source) {
      map.addSource(id, { type: 'raster', tiles: [url], tileSize: size, maxzoom: 7 })
      map.addLayer({
        id, source: id, type: 'raster',
        paint: { 'raster-opacity': opacity, 'raster-fade-duration': 0 },
      }, id === 'coverage' && map.getLayer('precip') ? 'precip' : 'reports')
    } else {
      if (source.tiles[0] !== url) source.setTiles([url])
      map.setPaintProperty(id, 'raster-opacity', opacity)
      map.setLayoutProperty(id, 'visibility', 'visible')
    }
  }

  function setFeatures(id: string, data: FeatureCollection) {
    map.getSource<GeoJSONSource>(id)?.setData(data)
  }

  const globe: RadarGlobe = {
    updateTiles(radar, coverage, size, coverageSize, opacity) {
      updateRaster('coverage', coverage, coverageSize, 0.45)
      updateRaster('precip', radar, size, opacity)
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
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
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
        paint: { 'circle-radius': 5, 'circle-color': '#2563eb', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
      })
    }
    options.onReady(globe)
  })
  return () => map.remove()
}
