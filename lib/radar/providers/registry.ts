import {
  buildHrrrForecastFrames,
  fetchHrrrRunMetadataSafe,
  IEM_HRRR_ATTRIBUTION,
  type HrrrFailureReason,
  isHrrrConusCoverage,
} from '@/lib/radar/hrrr'
import {
  buildFramesFromRainViewerPast,
  fetchRainViewerManifest,
  RAINVIEWER_ATTRIBUTION,
  RAINVIEWER_FRAME_STEP_MINUTES,
  RAINVIEWER_PAST_MINUTES,
  RAINVIEWER_TILE_COLOR_PARAM,
  RAINVIEWER_UNIVERSAL_BLUE_LEGEND,
} from '@/lib/radar/rainviewer'
import { getRadarCoverageRegion } from '@/lib/radar/providers/coverage'
import type {
  RadarLegendBand,
  RadarMetadata,
  RadarProvider,
  RadarProviderSelection,
} from '@/lib/radar/providers/types'

export const HRRR_RECOVERY_SECONDS = 30

export const REFLECTIVITY_LEGEND: RadarLegendBand[] = [
  ...RAINVIEWER_UNIVERSAL_BLUE_LEGEND,
]

export const RAINVIEWER_PROVIDER: RadarProvider = {
  id: 'rainviewer',
  displayName: 'RainViewer Radar',
  shortName: 'RainViewer',
  coverage: 'global',
  protocol: 'xyz',
  attribution: RAINVIEWER_ATTRIBUTION,
  refreshIntervalSeconds: 300,
  frameStepMinutes: RAINVIEWER_FRAME_STEP_MINUTES,
  pastMinutes: RAINVIEWER_PAST_MINUTES,
  supportsAnimation: true,
  qualityTier: 'community',
  xyz: {
    urlTemplate: `https://tilecache.rainviewer.com/v2/radar/{epochSeconds}/512/{z}/{x}/{y}/${RAINVIEWER_TILE_COLOR_PARAM}/1_1.png`,
    direct: true,
  },
  notes: [
    'Global composite radar tiles from the RainViewer Weather Maps API.',
    'Frame list and tile host come from weather-maps.json.',
  ],
}

export function selectRadarProvider(latitude: number, longitude: number): RadarProviderSelection {
  const region = getRadarCoverageRegion(latitude, longitude)
  return {
    selectedProvider: RAINVIEWER_PROVIDER,
    reason: `RainViewer global composite selected for ${region} coverage region.`,
  }
}

export async function buildRadarMetadata(
  latitude: number,
  longitude: number,
  fetchImpl?: typeof fetch,
  onHrrrFailure?: (reason: HrrrFailureReason) => void,
): Promise<RadarMetadata> {
  const selection = selectRadarProvider(latitude, longitude)
  const includeHrrr = isHrrrConusCoverage(latitude, longitude)
  const [manifest, hrrrRun] = await Promise.all([
    fetchRainViewerManifest(fetchImpl),
    includeHrrr ? fetchHrrrRunMetadataSafe(fetchImpl, onHrrrFailure) : Promise.resolve(null),
  ])

  const pastFrames = buildFramesFromRainViewerPast(manifest.past)
  const latestObservedMs = pastFrames.at(-1)?.timestamp
  const forecastFrames = hrrrRun && latestObservedMs != null
    ? buildHrrrForecastFrames(hrrrRun, latestObservedMs)
    : []
  const frames = forecastFrames.length > 0 ? [...pastFrames, ...forecastFrames] : pastFrames

  return {
    location: { lat: latitude, lon: longitude },
    generatedAt: new Date(manifest.generated * 1000).toISOString(),
    selectedProvider: selection.selectedProvider,
    ...(hrrrRun && forecastFrames.length > 0
      ? {
          forecastProvider: {
            id: 'iem-hrrr' as const,
            displayName: 'NOAA HRRR Future Radar',
            attribution: IEM_HRRR_ATTRIBUTION,
            modelInitUtc: hrrrRun.modelInitUtc,
          },
        }
      : {}),
    frames,
    // An observed-only response is complete outside the model footprint.
    refreshIntervalSeconds: includeHrrr && !forecastFrames.length
      ? HRRR_RECOVERY_SECONDS
      : RAINVIEWER_PROVIDER.refreshIntervalSeconds,
    legend: REFLECTIVITY_LEGEND,
    selectionReason: selection.reason,
    coverageRegion: getRadarCoverageRegion(latitude, longitude),
    rainviewer: {
      host: manifest.host,
      generated: manifest.generated,
      version: manifest.version,
      colorScheme: RAINVIEWER_TILE_COLOR_PARAM,
      smooth: true,
      snow: true,
      tileSize: 512,
    },
  }
}
