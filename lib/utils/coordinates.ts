const STRICT_COORDINATE_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const MAX_COORDINATE_LENGTH = 32
const NEAR_ZERO_DECIMALS = 7

/**
 * Parse a strict finite coordinate value in decimal or scientific notation.
 * Rejects trailing junk, whitespace, hex/binary literals, NaN, Infinity, and out-of-range values.
 */
export function parseCoordinateValue(
  raw: string | null | undefined,
  limit: number,
): number | null {
  if (!raw || raw.length > MAX_COORDINATE_LENGTH || !STRICT_COORDINATE_PATTERN.test(raw)) {
    return null
  }
  const value = Number(raw)
  if (!Number.isFinite(value) || Math.abs(value) > limit) return null
  return value === 0 ? 0 : value
}

/**
 * Parse a latitude/longitude pair with strict numeric and range validation.
 */
export function parseCoordinatePair(
  lat: string | null | undefined,
  lon: string | null | undefined,
): { lat: number; lon: number } | null {
  const parsedLat = parseCoordinateValue(lat, 90)
  const parsedLon = parseCoordinateValue(lon, 180)
  if (parsedLat === null || parsedLon === null) return null
  return { lat: parsedLat, lon: parsedLon }
}

/** Undefined means a place name. Null means an invalid numeric pair. */
export function parseCoordinateLabel(label: string): { lat: number; lon: number } | null | undefined {
  const pair = label.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/)
  return pair ? parseCoordinatePair(pair[1], pair[2]) : undefined
}

/**
 * Parse a single lat/lon query parameter pair, rejecting duplicate lat or lon keys.
 */
export function parseSingleCoordinateParams(
  params: URLSearchParams,
): { lat: number; lon: number } | null {
  if (params.getAll('lat').length !== 1 || params.getAll('lon').length !== 1) {
    return null
  }
  return parseCoordinatePair(params.get('lat'), params.get('lon'))
}

function stripTrailingFractionZeros(fixed: string): string {
  const trimmed = fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
  return trimmed === '-0' || trimmed === '' ? '0' : trimmed
}

/**
 * Format a finite coordinate for URL query parameters without scientific notation.
 * Normalizes -0 to "0" and avoids exponent notation for valid near-zero values.
 */
export function formatCoordinateParam(value: number, precision?: number): string {
  if (!Number.isFinite(value)) return ''
  if (value === 0) return '0'
  if (precision !== undefined) {
    return stripTrailingFractionZeros(value.toFixed(precision))
  }
  const raw = String(value)
  if (!/[eE]/.test(raw)) return raw
  return stripTrailingFractionZeros(value.toFixed(NEAR_ZERO_DECIMALS))
}
