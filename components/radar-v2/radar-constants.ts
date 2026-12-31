export { CARTO_VOYAGER_XYZ_URL as CARTO_VOYAGER_URL } from '@/lib/maps/carto-basemap'

export const HAS_CARTO_KEY = Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim())
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const GLOBE_ZOOM_LIMIT = 5
export const FULL_GLOBE_ZOOM = GLOBE_ZOOM_LIMIT - 1

export const BASE_ANIMATION_INTERVAL_MS = 500
export const LATEST_FRAME_DWELL_MS = 1500
// Includes normal playback dwell, even at the end of the loop.
export const MAX_FRAME_LOAD_WAIT_MS = 3000
export const URL_SYNC_DEBOUNCE_MS = 300
export const MANIFEST_REFRESH_MS = 5 * 60 * 1000
export const RADAR_OVERLAY_REFRESH_MS = 2 * 60 * 1000

export {
  RAINVIEWER_UNIVERSAL_BLUE_LEGEND as RAINVIEWER_LEGEND,
} from '@/lib/radar/rainviewer/constants'
