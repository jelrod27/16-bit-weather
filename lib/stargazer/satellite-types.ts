/**
 * Client-Safe Multi-Satellite Catalog, Types & Ground-Track Interpolation
 *
 * Kept strictly free of `satellite.js` (whose v7 barrel pulls in Node WASM/worker_threads)
 * so client components stay lean and browser-bundle-safe while SGP4 runs server-side.
 */

export type SatelliteCategory = 'station' | 'telescope' | 'weather' | 'earth';

export interface SatelliteCatalogEntry {
  noradId: number;
  name: string;
  shortName: string;
  category: SatelliteCategory;
  /** Standard intrinsic magnitude at 1000 km range & 50% illumination */
  stdMag: number;
  /** Accent hex color for dome trajectory rendering */
  color: string;
  description: string;
}

export interface SatelliteTle {
  noradId: number;
  name: string;
  line1: string;
  line2: string;
  fetchedAt: string;
}

export interface SatelliteTrajectoryPoint {
  timeMs: number;
  altitude: number;
  azimuth: number;
  rangeKm: number;
  sunlit: boolean;
  magnitude: number | null;
}

export type SatelliteVisibilityKind = 'visible' | 'eclipsed' | 'daylight';

export interface SatellitePassDetail {
  id: string;
  noradId: number;
  name: string;
  shortName: string;
  category: SatelliteCategory;
  color: string;
  riseTimeMs: number;
  maxTimeMs: number;
  setTimeMs: number;
  riseAzimuth: number;
  riseDirection: string;
  maxElevation: number;
  maxAzimuth: number;
  setAzimuth: number;
  setDirection: string;
  durationSec: number;
  sunlitDurationSec: number;
  visibilityKind: SatelliteVisibilityKind;
  /** Exact instant satellite enters Earth's shadow mid-pass, if applicable */
  eclipseEntryMs: number | null;
  eclipseEntryAltitude: number | null;
  /** Exact instant satellite exits Earth's shadow mid-pass, if applicable */
  eclipseExitMs: number | null;
  eclipseExitAltitude: number | null;
  /** Peak brightness (lowest magnitude number) during sunlit segment */
  bestMagnitude: number | null;
  /** Observer solar altitude at pass midpoint */
  observerSunAltitude: number;
  /** Dense trajectory samples for Sky Dome arc rendering and playback */
  trajectory: SatelliteTrajectoryPoint[];
}

export interface GroundTrackPoint {
  lat: number;
  lon: number;
  timeMs: number;
  sunlit: boolean;
}

export interface LiveSatelliteState {
  noradId: number;
  name: string;
  shortName: string;
  category: SatelliteCategory;
  color: string;
  timestampMs: number;
  subLat: number;
  subLon: number;
  altitudeKm: number;
  velocityKmS: number;
  rangeKm: number;
  altitudeDeg: number;
  azimuthDeg: number;
  aboveHorizon: boolean;
  sunlit: boolean;
  /** Footprint radius on Earth's surface (degrees of arc) where sat is >0° elevation */
  footprintRadiusDeg: number;
  /** 1-orbit ground track split into segments so paths never streak across ±180° */
  groundTrackSegments: GroundTrackPoint[][];
}

export interface SatelliteFleetResponse {
  generatedAt: string;
  satellites: SatelliteCatalogEntry[];
  passes: SatellitePassDetail[];
  /** Server-propagated live telemetry + 1-orbit ground tracks indexed by NORAD ID */
  liveStates: Record<string, LiveSatelliteState>;
  availability: {
    status: 'ready' | 'partial' | 'unavailable';
    loadedCount: number;
    totalCount: number;
  };
  source: string;
}

/**
 * Format a pass duration in seconds cleanly so short (<60s) sunlit windows never display "0m".
 */
export function formatPassDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem >= 15 ? `${mins}m ${rem}s` : `${mins}m`;
}

/**
 * Honest pass illumination summary covering full sunlit, eclipse entry, and eclipse exit passes.
 */
export function describePassIllumination(pass: Pick<
  SatellitePassDetail,
  'durationSec' | 'sunlitDurationSec' | 'eclipseEntryMs' | 'eclipseEntryAltitude' | 'eclipseExitMs' | 'eclipseExitAltitude'
>): string {
  if (pass.eclipseEntryMs !== null && pass.eclipseExitMs !== null) {
    return `Sunlit for ${formatPassDuration(pass.sunlitDurationSec)} between shadow transitions.`;
  }
  if (pass.eclipseEntryMs !== null) {
    return `Sunlit for ${formatPassDuration(pass.sunlitDurationSec)} before entering Earth's shadow at ${Math.round(pass.eclipseEntryAltitude ?? 0)}°.`;
  }
  if (pass.eclipseExitMs !== null) {
    return `Emerges from Earth's shadow at ${Math.round(pass.eclipseExitAltitude ?? 0)}°, then sunlit for ${formatPassDuration(pass.sunlitDurationSec)}.`;
  }
  return `Sunlit across the entire ${formatPassDuration(pass.durationSec)} pass.`;
}

export const SATELLITE_CATALOG: readonly SatelliteCatalogEntry[] = [
  {
    noradId: 25544,
    name: 'ISS (ZARYA)',
    shortName: 'ISS',
    category: 'station',
    stdMag: -1.8,
    color: '#38bdf8',
    description: 'International Space Station — brightest human-made object in night skies.',
  },
  {
    noradId: 48274,
    name: 'Tiangong (CSS)',
    shortName: 'Tiangong',
    category: 'station',
    stdMag: -0.6,
    color: '#f59e0b',
    description: 'China Space Station — rivals Jupiter in brightness during favorable passes.',
  },
  {
    noradId: 20580,
    name: 'Hubble (HST)',
    shortName: 'Hubble',
    category: 'telescope',
    stdMag: 1.3,
    color: '#c084fc',
    description: 'Hubble Space Telescope — low-inclination (~28.5°) iconic space observatory.',
  },
  {
    noradId: 33591,
    name: 'NOAA 19',
    shortName: 'NOAA 19',
    category: 'weather',
    stdMag: 2.8,
    color: '#34d399',
    description: 'Polar-orbiting weather satellite monitoring global storms and clouds.',
  },
  {
    noradId: 40697,
    name: 'Sentinel-2A',
    shortName: 'Sentinel-2A',
    category: 'earth',
    stdMag: 3.0,
    color: '#60a5fa',
    description: 'ESA multispectral Earth observation satellite in sun-synchronous orbit.',
  },
  {
    noradId: 49260,
    name: 'Landsat 9',
    shortName: 'Landsat 9',
    category: 'earth',
    stdMag: 3.3,
    color: '#fb7185',
    description: 'NASA/USGS Earth-imaging satellite in sun-synchronous polar orbit.',
  },
] as const;

/**
 * Smoothly advance a spacecraft's sub-satellite position along its precomputed
 * 1-orbit ground track between server refreshes without needing SGP4 on the client.
 * Returns `null` once `nowMs` passes the final precomputed sample so expired
 * snapshots never jump backward to request time under a "LIVE TRACK" label.
 */
export function interpolateLiveSatelliteState(
  state: LiveSatelliteState,
  nowMs: number,
): LiveSatelliteState | null {
  const flat = state.groundTrackSegments.flat();
  if (flat.length < 2) return null;
  const first = flat[0]!;
  const last = flat[flat.length - 1]!;
  if (nowMs < first.timeMs - 120_000 || nowMs > last.timeMs + 120_000) {
    return null;
  }

  for (let i = 0; i < flat.length - 1; i++) {
    const a = flat[i]!;
    const b = flat[i + 1]!;
    if (nowMs >= a.timeMs && nowMs <= b.timeMs) {
      const span = b.timeMs - a.timeMs || 1;
      const t = (nowMs - a.timeMs) / span;
      // Smoothly wrap across the ±180° antimeridian instead of stalling
      let dLon = b.lon - a.lon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      let interpLon = a.lon + dLon * t;
      if (interpLon > 180) interpLon -= 360;
      if (interpLon < -180) interpLon += 360;
      return {
        ...state,
        subLat: Math.round((a.lat + (b.lat - a.lat) * t) * 100) / 100,
        subLon: Math.round(interpLon * 100) / 100,
        sunlit: t < 0.5 ? a.sunlit : b.sunlit,
        timestampMs: nowMs,
      };
    }
  }
  const edge = nowMs <= first.timeMs ? first : last;
  return {
    ...state,
    subLat: edge.lat,
    subLon: edge.lon,
    sunlit: edge.sunlit,
    timestampMs: nowMs,
  };
}
