export interface RadarCoordinateTarget {
  latitude: number
  longitude: number
  label: string
}

export interface RadarSelectedPlace {
  latitude: number
  longitude: number
}

interface SearchParamsReader {
  get(name: string): string | null
}

export function resolveRadarSelectedPlace(options: {
  weatherCoordinates?: { lat?: number | null; lon?: number | null } | null
  coordinateTarget?: RadarCoordinateTarget | null
  warningId?: string | null
}): RadarSelectedPlace | null {
  const { weatherCoordinates, coordinateTarget, warningId } = options

  if (
    weatherCoordinates &&
    typeof weatherCoordinates.lat === 'number' &&
    Number.isFinite(weatherCoordinates.lat) &&
    typeof weatherCoordinates.lon === 'number' &&
    Number.isFinite(weatherCoordinates.lon)
  ) {
    return {
      latitude: weatherCoordinates.lat,
      longitude: weatherCoordinates.lon,
    }
  }

  if (
    !warningId &&
    coordinateTarget &&
    Number.isFinite(coordinateTarget.latitude) &&
    Number.isFinite(coordinateTarget.longitude)
  ) {
    return {
      latitude: coordinateTarget.latitude,
      longitude: coordinateTarget.longitude,
    }
  }

  return null
}

export function parseRadarCoordinateTarget(
  searchParams: SearchParamsReader,
): RadarCoordinateTarget | null {
  const latRaw = searchParams.get('lat')
  const lonRaw = searchParams.get('lon')

  if (!latRaw?.trim() || !lonRaw?.trim()) return null

  const latitude = Number(latRaw)
  const longitude = Number(lonRaw)

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null

  return {
    latitude,
    longitude,
    label: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
  }
}
