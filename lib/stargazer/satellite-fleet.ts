/**
 * Multi-Satellite Fleet Pass Predictor & Orbital Telemetry Engine (Server-Only SGP4)
 *
 * Uses `satellite.js` (SGP4) + `astronomy-engine` Sun vector for physically accurate:
 * - True Earth-shadow (cylindrical umbra) sunlit vs eclipsed detection
 * - Accurate observer solar depression (twilight/night visibility)
 * - Pre-filtered daylight windows & reused pass Sun vectors to keep CPU bounded
 * - Single-flight `createTtlCache` with 24h stale-while-error fallback for CelesTrak TLEs
 * - Strict finite-vector and NORAD ID validation so decayed/corrupted TLEs never emit NaN
 */

import * as satellite from 'satellite.js';
import {
  Body,
  Equator,
  GeoVector,
  Horizon,
  MakeTime,
  Observer,
  RotateVector,
  Rotation_EQJ_EQD,
} from 'astronomy-engine';
import { createTtlCache } from '@/lib/cache/ttl-cache';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import {
  SATELLITE_CATALOG,
  type GroundTrackPoint,
  type LiveSatelliteState,
  type SatelliteCatalogEntry,
  type SatelliteFleetResponse,
  type SatellitePassDetail,
  type SatelliteTle,
  type SatelliteTrajectoryPoint,
  type SatelliteVisibilityKind,
} from '@/lib/stargazer/satellite-types';

export { SATELLITE_CATALOG };
export type {
  LiveSatelliteState,
  SatelliteCatalogEntry,
  SatelliteFleetResponse,
  SatellitePassDetail,
  SatelliteTle,
};

// ============================================================================
// Physics & Geometry Helpers
// ============================================================================

const EARTH_RADIUS_KM = 6378.137;
const AU_KM = 149597870.7;
const MAX_TLE_RESPONSE_BYTES = 4096;
const COMPASS_16 = [
  'N', 'NNE', 'NE', 'ENE',
  'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW',
  'W', 'WNW', 'NW', 'NNW',
] as const;

interface SunEciVector {
  x: number;
  y: number;
  z: number;
  ux: number;
  uy: number;
  uz: number;
}

function isFiniteVec3(v: { x: number; y: number; z: number }): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

export function azimuthToCompass16(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  return COMPASS_16[Math.round(normalized / 22.5) % 16]!;
}

/**
 * Compute geocentric Sun position vector in true-equator-of-date ECI (km)
 * and its unit direction vector for Earth-shadow and phase-angle calculations.
 */
function getSunEciKm(date: Date): SunEciVector {
  const astroTime = MakeTime(date);
  const eqj = GeoVector(Body.Sun, astroTime, true);
  const eqd = RotateVector(Rotation_EQJ_EQD(astroTime), eqj);
  const x = eqd.x * AU_KM;
  const y = eqd.y * AU_KM;
  const z = eqd.z * AU_KM;
  const len = Math.hypot(x, y, z) || 1;
  return { x, y, z, ux: x / len, uy: y / len, uz: z / len };
}

/**
 * Cylindrical Earth-shadow check in ECI coordinates.
 * Returns true if the spacecraft receives direct sunlight (not in Earth's umbra).
 */
export function isSatelliteSunlit(
  satEciKm: { x: number; y: number; z: number },
  date: Date,
  precomputedSun?: SunEciVector,
): boolean {
  const sun = precomputedSun ?? getSunEciKm(date);
  const dot = satEciKm.x * sun.ux + satEciKm.y * sun.uy + satEciKm.z * sun.uz;
  if (dot >= 0) return true; // Sunward side of Earth
  const satRadiusSq = satEciKm.x ** 2 + satEciKm.y ** 2 + satEciKm.z ** 2;
  const perpDistSq = Math.max(0, satRadiusSq - dot * dot);
  return perpDistSq > EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}

/**
 * Observer's accurate solar altitude in degrees using `astronomy-engine`.
 */
export function getObserverSolarAltitude(lat: number, lon: number, date: Date): number {
  const observer = new Observer(lat, lon, 0);
  const astroTime = MakeTime(date);
  const eq = Equator(Body.Sun, astroTime, observer, true, true);
  const hor = Horizon(astroTime, observer, eq.ra, eq.dec, 'normal');
  return hor.altitude;
}

/**
 * Estimate apparent visual magnitude from standard magnitude, range (km),
 * and solar phase angle (Lambertian diffuse sphere approximation).
 */
export function estimateSatelliteMagnitude(
  stdMag: number,
  rangeKm: number,
  satEciKm: { x: number; y: number; z: number },
  obsEciKm: { x: number; y: number; z: number },
  date: Date,
  precomputedSun?: SunEciVector,
): number {
  const sun = precomputedSun ?? getSunEciKm(date);
  const ox = obsEciKm.x - satEciKm.x;
  const oy = obsEciKm.y - satEciKm.y;
  const oz = obsEciKm.z - satEciKm.z;
  const oLen = Math.hypot(ox, oy, oz) || 1;

  const cosPhase = Math.max(
    -1,
    Math.min(1, (ox * sun.ux + oy * sun.uy + oz * sun.uz) / oLen),
  );
  const phase = Math.acos(cosPhase);
  const phaseFn = Math.max(0.05, (Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI);
  const phaseCorrection = -2.5 * Math.log10(phaseFn / (1 / Math.PI));

  const distanceCorrection = 5 * Math.log10(Math.max(150, rangeKm) / 1000);
  return Math.round((stdMag + distanceCorrection + phaseCorrection) * 10) / 10;
}

function geodeticToEciKm(
  observerGd: satellite.GeodeticLocation,
  gmst: number,
): { x: number; y: number; z: number } {
  const ecf = satellite.geodeticToEcf(observerGd);
  const cosG = Math.cos(gmst);
  const sinG = Math.sin(gmst);
  return {
    x: ecf.x * cosG - ecf.y * sinG,
    y: ecf.x * sinG + ecf.y * cosG,
    z: ecf.z,
  };
}

// ============================================================================
// Pass Calculation (Two-Phase Coarse -> Pre-Filtered Fine SGP4 Search)
// ============================================================================

export interface ComputePassesOptions {
  /** Number of days forward to search (default: 2 days = 48h, max 3 days) */
  days?: number;
  /** Minimum elevation threshold in degrees (default: 10°) */
  minElevationDeg?: number;
  /** Include non-visible eclipsed/daylight passes as well? (default: false) */
  includeNonVisible?: boolean;
  /** Maximum passes to return per satellite */
  maxPasses?: number;
}

function sampleSatelliteAt(
  satrec: satellite.SatRec,
  sat: SatelliteCatalogEntry,
  observerGd: satellite.GeodeticLocation,
  timeMs: number,
  sunVec: SunEciVector,
): SatelliteTrajectoryPoint | null {
  const date = new Date(timeMs);
  const pv = satellite.propagate(satrec, date);
  if (
    !pv ||
    satrec.error !== 0 ||
    typeof pv.position === 'boolean' ||
    !pv.position ||
    !isFiniteVec3(pv.position)
  ) {
    return null;
  }

  const posEci = pv.position;
  const gmst = satellite.gstime(date);
  const posEcf = satellite.eciToEcf(posEci, gmst);
  const look = satellite.ecfToLookAngles(observerGd, posEcf);

  const altitude = satellite.radiansToDegrees(look.elevation);
  const azimuth = ((satellite.radiansToDegrees(look.azimuth) % 360) + 360) % 360;
  const rangeKm = look.rangeSat;
  if (!Number.isFinite(altitude) || !Number.isFinite(azimuth) || !Number.isFinite(rangeKm)) {
    return null;
  }

  const sunlit = isSatelliteSunlit(posEci, date, sunVec);

  let magnitude: number | null = null;
  if (sunlit) {
    const obsEci = geodeticToEciKm(observerGd, gmst);
    magnitude = estimateSatelliteMagnitude(sat.stdMag, rangeKm, posEci, obsEci, date, sunVec);
  }

  return {
    timeMs,
    altitude: Math.round(altitude * 10) / 10,
    azimuth: Math.round(azimuth * 10) / 10,
    rangeKm: Math.round(rangeKm),
    sunlit,
    magnitude,
  };
}

/**
 * Compute detailed upcoming passes with dense trajectories and true Earth-shadow events
 * for a single satellite from its TLE.
 */
export function computeSatellitePasses(
  sat: SatelliteCatalogEntry,
  tle: Pick<SatelliteTle, 'line1' | 'line2'>,
  lat: number,
  lon: number,
  startDate: Date = new Date(),
  options: ComputePassesOptions = {},
): SatellitePassDetail[] {
  const days = Math.min(3, Math.max(1, options.days ?? 2));
  const minElevationDeg = options.minElevationDeg ?? 10;
  const includeNonVisible = options.includeNonVisible ?? false;
  const maxPasses = options.maxPasses ?? 8;

  const satrec = satellite.twoline2satrec(tle.line1, tle.line2);
  if (satrec.error !== 0) return [];

  const observerGd: satellite.GeodeticLocation = {
    latitude: satellite.degreesToRadians(lat),
    longitude: satellite.degreesToRadians(lon),
    height: 0,
  };

  const startMs = Math.floor(startDate.getTime() / 60_000) * 60_000;
  const endMs = startMs + days * 86400_000;
  const coarseStepMs = 60_000; // 1 min coarse scan aligned to UTC minutes
  const fineStepMs = 15_000;   // 15 sec pass trajectory sampling aligned to 15s ticks

  // Step 1: Identify rough windows where satellite rises above 2°
  const candidateWindows: Array<{ start: number; end: number }> = [];
  let inWindow = false;
  let windowStart = startMs;

  for (let t = startMs; t <= endMs; t += coarseStepMs) {
    const date = new Date(t);
    const pv = satellite.propagate(satrec, date);
    if (
      !pv ||
      satrec.error !== 0 ||
      typeof pv.position === 'boolean' ||
      !pv.position ||
      !isFiniteVec3(pv.position)
    ) {
      continue;
    }
    const gmst = satellite.gstime(date);
    const look = satellite.ecfToLookAngles(observerGd, satellite.eciToEcf(pv.position, gmst));
    const elDeg = satellite.radiansToDegrees(look.elevation);
    if (!Number.isFinite(elDeg)) continue;

    if (elDeg >= 2) {
      if (!inWindow) {
        inWindow = true;
        windowStart = Math.max(startMs, t - coarseStepMs);
      }
    } else if (inWindow) {
      inWindow = false;
      candidateWindows.push({ start: windowStart, end: Math.min(endMs, t + coarseStepMs) });
    }
  }
  if (inWindow) {
    candidateWindows.push({ start: windowStart, end: endMs });
  }

  // Step 2: Pre-filter daylight windows, then refine at 15-second resolution
  const passes: SatellitePassDetail[] = [];

  for (const win of candidateWindows) {
    const winMidDate = new Date((win.start + win.end) / 2);
    const roughSunAlt = getObserverSolarAltitude(lat, lon, winMidDate);
    // Skip obvious daytime passes before running expensive fine sampling
    if (!includeNonVisible && roughSunAlt >= -4) continue;

    // Sun moves < 0.007° during a 10-minute LEO pass — compute once per pass window
    const passSunVec = getSunEciKm(winMidDate);

    const points: SatelliteTrajectoryPoint[] = [];
    const alignedWinStart = Math.floor(win.start / fineStepMs) * fineStepMs;
    for (let t = alignedWinStart; t <= win.end; t += fineStepMs) {
      const pt = sampleSatelliteAt(satrec, sat, observerGd, t, passSunVec);
      if (pt && pt.altitude >= minElevationDeg) {
        points.push(pt);
      }
    }
    if (points.length < 2) continue;

    let maxPt = points[0]!;
    let sunlitSamples = 0;
    let bestMag: number | null = null;
    let eclipseEntryMs: number | null = null;
    let eclipseEntryAltitude: number | null = null;
    let eclipseExitMs: number | null = null;
    let eclipseExitAltitude: number | null = null;

    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      if (p.altitude > maxPt.altitude) maxPt = p;
      if (p.sunlit) {
        sunlitSamples++;
        if (p.magnitude !== null && (bestMag === null || p.magnitude < bestMag)) {
          bestMag = p.magnitude;
        }
      }
      if (i > 0) {
        const prev = points[i - 1]!;
        if (prev.sunlit && !p.sunlit && eclipseEntryMs === null) {
          eclipseEntryMs = p.timeMs;
          eclipseEntryAltitude = p.altitude;
        } else if (!prev.sunlit && p.sunlit && eclipseExitMs === null) {
          eclipseExitMs = p.timeMs;
          eclipseExitAltitude = p.altitude;
        }
      }
    }

    const risePt = points[0]!;
    const setPt = points[points.length - 1]!;
    const durationSec = Math.max(fineStepMs / 1000, Math.round((setPt.timeMs - risePt.timeMs) / 1000));
    const sunlitDurationSec = Math.round((sunlitSamples / points.length) * durationSec);
    const midDate = new Date((risePt.timeMs + setPt.timeMs) / 2);
    const observerSunAltitude = Math.round(getObserverSolarAltitude(lat, lon, midDate) * 10) / 10;

    let visibilityKind: SatelliteVisibilityKind;
    if (observerSunAltitude >= -5) {
      visibilityKind = 'daylight';
    } else if (sunlitSamples === 0 || sunlitDurationSec < 15) {
      visibilityKind = 'eclipsed';
    } else {
      visibilityKind = 'visible';
    }

    if (!includeNonVisible && visibilityKind !== 'visible') continue;

    passes.push({
      id: `${sat.noradId}-${Math.round(risePt.timeMs / 60_000)}`,
      noradId: sat.noradId,
      name: sat.name,
      shortName: sat.shortName,
      category: sat.category,
      color: sat.color,
      riseTimeMs: risePt.timeMs,
      maxTimeMs: maxPt.timeMs,
      setTimeMs: setPt.timeMs,
      riseAzimuth: risePt.azimuth,
      riseDirection: azimuthToCompass16(risePt.azimuth),
      maxElevation: Math.round(maxPt.altitude),
      maxAzimuth: maxPt.azimuth,
      setAzimuth: setPt.azimuth,
      setDirection: azimuthToCompass16(setPt.azimuth),
      durationSec,
      sunlitDurationSec,
      visibilityKind,
      eclipseEntryMs,
      eclipseEntryAltitude,
      eclipseExitMs,
      eclipseExitAltitude,
      bestMagnitude: bestMag,
      observerSunAltitude,
      trajectory: points,
    });

    if (passes.length >= maxPasses) break;
  }

  return passes;
}

// ============================================================================
// Live Orbital Telemetry & 1-Orbit Ground Track
// ============================================================================

/**
 * Compute live spacecraft telemetry and antimeridian-split 1-orbit ground track.
 */
export function computeLiveSatelliteState(
  sat: SatelliteCatalogEntry,
  tle: Pick<SatelliteTle, 'line1' | 'line2'>,
  lat: number,
  lon: number,
  now: Date = new Date(),
): LiveSatelliteState | null {
  const satrec = satellite.twoline2satrec(tle.line1, tle.line2);
  if (satrec.error !== 0) return null;

  const pv = satellite.propagate(satrec, now);
  if (
    !pv ||
    satrec.error !== 0 ||
    typeof pv.position === 'boolean' ||
    !pv.position ||
    typeof pv.velocity === 'boolean' ||
    !pv.velocity ||
    !isFiniteVec3(pv.position) ||
    !isFiniteVec3(pv.velocity)
  ) {
    return null;
  }

  const posEci = pv.position;
  const velEci = pv.velocity;
  const gmst = satellite.gstime(now);
  const gd = satellite.eciToGeodetic(posEci, gmst);
  const subLat = satellite.degreesLat(gd.latitude);
  const subLon = satellite.degreesLong(gd.longitude);
  const altitudeKm = gd.height;
  const velocityKmS = Math.hypot(velEci.x, velEci.y, velEci.z);

  const observerGd: satellite.GeodeticLocation = {
    latitude: satellite.degreesToRadians(lat),
    longitude: satellite.degreesToRadians(lon),
    height: 0,
  };
  const look = satellite.ecfToLookAngles(observerGd, satellite.eciToEcf(posEci, gmst));
  const altitudeDeg = satellite.radiansToDegrees(look.elevation);
  const azimuthDeg = ((satellite.radiansToDegrees(look.azimuth) % 360) + 360) % 360;
  if (
    !Number.isFinite(subLat) ||
    !Number.isFinite(subLon) ||
    !Number.isFinite(altitudeKm) ||
    !Number.isFinite(velocityKmS) ||
    !Number.isFinite(look.rangeSat) ||
    !Number.isFinite(altitudeDeg) ||
    !Number.isFinite(azimuthDeg)
  ) {
    return null;
  }

  const sunVec = getSunEciKm(now);
  const sunlit = isSatelliteSunlit(posEci, now, sunVec);

  const footprintRadiusDeg =
    Math.acos(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + Math.max(100, altitudeKm))) * (180 / Math.PI);

  // Build 1-orbit ground track (-30 min to +66 min, 2-min steps), split at antimeridian
  const segments: GroundTrackPoint[][] = [];
  let currentSeg: GroundTrackPoint[] = [];
  let prevLon: number | null = null;
  const nowMs = now.getTime();

  for (let offsetMin = -30; offsetMin <= 66; offsetMin += 2) {
    const tMs = nowMs + offsetMin * 60_000;
    const tDate = new Date(tMs);
    const tpv = satellite.propagate(satrec, tDate);
    if (
      !tpv ||
      satrec.error !== 0 ||
      typeof tpv.position === 'boolean' ||
      !tpv.position ||
      !isFiniteVec3(tpv.position)
    ) {
      continue;
    }
    const tGmst = satellite.gstime(tDate);
    const tGd = satellite.eciToGeodetic(tpv.position, tGmst);
    const ptLat = satellite.degreesLat(tGd.latitude);
    const ptLon = satellite.degreesLong(tGd.longitude);
    if (!Number.isFinite(ptLat) || !Number.isFinite(ptLon)) continue;
    const ptSunlit = isSatelliteSunlit(tpv.position, tDate, sunVec);

    if (prevLon !== null && Math.abs(ptLon - prevLon) > 180) {
      if (currentSeg.length > 0) segments.push(currentSeg);
      currentSeg = [];
    }
    currentSeg.push({
      lat: Math.round(ptLat * 100) / 100,
      lon: Math.round(ptLon * 100) / 100,
      timeMs: tMs,
      sunlit: ptSunlit,
    });
    prevLon = ptLon;
  }
  if (currentSeg.length > 0) segments.push(currentSeg);

  return {
    noradId: sat.noradId,
    name: sat.name,
    shortName: sat.shortName,
    category: sat.category,
    color: sat.color,
    timestampMs: nowMs,
    subLat: Math.round(subLat * 100) / 100,
    subLon: Math.round(subLon * 100) / 100,
    altitudeKm: Math.round(altitudeKm),
    velocityKmS: Math.round(velocityKmS * 100) / 100,
    rangeKm: Math.round(look.rangeSat),
    altitudeDeg: Math.round(altitudeDeg * 10) / 10,
    azimuthDeg: Math.round(azimuthDeg * 10) / 10,
    aboveHorizon: altitudeDeg > 0,
    sunlit,
    footprintRadiusDeg: Math.round(footprintRadiusDeg * 10) / 10,
    groundTrackSegments: segments,
  };
}

// ============================================================================
// Server-Side CelesTrak TLE Fetcher (Single-Flight + Stale-While-Error Cache)
// ============================================================================

const TLE_TTL_MS = 2 * 60 * 60 * 1000;      // 2h fresh
const TLE_STALE_MS = 24 * 60 * 60 * 1000;   // 24h stale fallback during CelesTrak outages

const tleCache = createTtlCache<SatelliteTle>({
  ttlMs: TLE_TTL_MS,
  staleMs: TLE_STALE_MS,
  maxEntries: 16,
});

/**
 * Parse and validate a CelesTrak 3-line TLE response, confirming catalog NORAD ID match
 * and clean SGP4 initialization (`satrec.error === 0`).
 */
export function parseTleResponse(text: string, noradId: number, catalogName: string): SatelliteTle | null {
  if (!text || text.length > MAX_TLE_RESPONSE_BYTES) return null;
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const line1Idx = lines.findIndex((line) => line.startsWith('1 ') && line.length >= 68);
  if (line1Idx === -1 || line1Idx + 1 >= lines.length) return null;
  const line1 = lines[line1Idx]!;
  const line2 = lines[line1Idx + 1]!;
  if (!line2.startsWith('2 ') || line2.length < 68) return null;

  // Verify NORAD catalog number in both lines matches the requested spacecraft
  const expectedId = String(noradId).padStart(5, '0');
  const line1Id = line1.slice(2, 7).trim().padStart(5, '0');
  const line2Id = line2.slice(2, 7).trim().padStart(5, '0');
  if (line1Id !== expectedId || line2Id !== expectedId) return null;

  const satrec = satellite.twoline2satrec(line1, line2);
  if (satrec.error !== 0) return null;

  return {
    noradId,
    name: catalogName,
    line1,
    line2,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchSingleTle(sat: SatelliteCatalogEntry): Promise<SatelliteTle | null> {
  const key = String(sat.noradId);
  try {
    return await tleCache.load(key, async () => {
      const url = `https://celestrak.org/NORAD/elements/gp.php?CATNR=${sat.noradId}&FORMAT=TLE`;
      const res = await fetchWithTimeout(url, {
        timeoutMs: 5000,
        maxRetries: 0,
        headers: {
          'User-Agent': '16-Bit-Weather/1.0 (+https://www.16bitweather.co)',
          Accept: 'text/plain',
        },
        next: { revalidate: 7200 },
      });
      if (!res.ok) throw new Error(`CelesTrak HTTP ${res.status}`);
      const text = await res.text();
      const parsed = parseTleResponse(text, sat.noradId, sat.name);
      if (!parsed) throw new Error(`Invalid TLE for NORAD ${sat.noradId}`);
      return parsed;
    });
  } catch {
    return tleCache.getStale(key) ?? null;
  }
}

/**
 * Fetch TLEs for the curated bright satellite fleet and compute upcoming visible passes
 * and live telemetry for the observer's coordinates (never exposing raw TLE strings to clients).
 */
export async function fetchSatelliteFleetSnapshot(
  lat: number,
  lon: number,
  now: Date = new Date(),
  days = 2,
): Promise<SatelliteFleetResponse> {
  const boundedDays = Math.min(3, Math.max(1, Math.round(days)));
  const results = await Promise.allSettled(
    SATELLITE_CATALOG.map((sat) => fetchSingleTle(sat)),
  );

  let loadedCount = 0;
  const allPasses: SatellitePassDetail[] = [];
  const liveStates: Record<string, LiveSatelliteState> = {};

  results.forEach((result, idx) => {
    if (result.status !== 'fulfilled' || !result.value) return;
    const sat = SATELLITE_CATALOG[idx]!;
    const tle = result.value;
    loadedCount++;

    const live = computeLiveSatelliteState(sat, tle, lat, lon, now);
    if (live) {
      liveStates[String(sat.noradId)] = live;
    }

    const satPasses = computeSatellitePasses(sat, tle, lat, lon, now, {
      days: boundedDays,
      minElevationDeg: 10,
      includeNonVisible: false,
      maxPasses: 6,
    });
    allPasses.push(...satPasses);
  });

  allPasses.sort((a, b) => a.riseTimeMs - b.riseTimeMs);

  const totalCount = SATELLITE_CATALOG.length;
  const status =
    loadedCount === totalCount
      ? 'ready'
      : loadedCount > 0
        ? 'partial'
        : 'unavailable';

  return {
    generatedAt: now.toISOString(),
    satellites: [...SATELLITE_CATALOG],
    passes: allPasses,
    liveStates,
    availability: { status, loadedCount, totalCount },
    source: 'CelesTrak GP TLEs propagated server-side via SGP4 + astronomy-engine Earth-shadow geometry',
  };
}
