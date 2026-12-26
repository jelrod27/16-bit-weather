import { parseCoordinateLabel } from '@/lib/utils/coordinates'

/** City search needs a label. A numeric pin needs the reverse lookup instead. */
export function geocodingSearchParams(input: string, limit: 1 | 5 = 1): URLSearchParams {
  const q = input.trim()
  const point = parseCoordinateLabel(q)
  if (!q || point === null) throw new Error('Enter a city or valid latitude and longitude.')
  return new URLSearchParams(point
    ? { lat: String(point.lat), lon: String(point.lon) }
    : { q, limit: String(limit) })
}
