const DEG_TO_RAD = Math.PI / 180;

/** Great-circle distance for two latitude/longitude pairs, all angles in degrees. */
export function angularSeparationDeg(
  latitude1: number,
  longitude1: number,
  latitude2: number,
  longitude2: number,
): number {
  const a1 = latitude1 * DEG_TO_RAD;
  const a2 = latitude2 * DEG_TO_RAD;
  const delta = (longitude1 - longitude2) * DEG_TO_RAD;
  const cosine = Math.sin(a1) * Math.sin(a2) + Math.cos(a1) * Math.cos(a2) * Math.cos(delta);
  return Math.acos(Math.max(-1, Math.min(1, cosine))) / DEG_TO_RAD;
}
