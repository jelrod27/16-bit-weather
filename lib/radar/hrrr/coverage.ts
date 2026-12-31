// The forecast footprint used by the radar manifest, in west/south/east/north order.
export const HRRR_BOUNDS = [-126, 21.5, -66, 49.9] as const
const [west, south, east, north] = HRRR_BOUNDS

export function isHrrrConusCoverage(latitude: number, longitude: number): boolean {
  return latitude >= south && latitude <= north && longitude >= west && longitude <= east
}

// Project once into normalized Web Mercator coordinates. XYZ rows run north to south.
function mercatorY(latitude: number): number {
  return (1 - Math.asinh(Math.tan(latitude * Math.PI / 180)) / Math.PI) / 2
}

const left = (west + 180) / 360
const right = (east + 180) / 360
const top = mercatorY(north)
const bottom = mercatorY(south)

export function hrrrTileIntersectsCoverage(z: number, x: number, y: number): boolean {
  const scale = 2 ** z
  // Keep partial edge tiles, even when their centers lie outside the footprint.
  return x + 1 > left * scale && x < right * scale && y + 1 > top * scale && y < bottom * scale
}
