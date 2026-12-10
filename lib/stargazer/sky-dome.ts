/**
 * Interactive Sky Dome Astronomy & Projection Engine
 *
 * Computes real-time topocentric horizontal coordinates (Alt/Az) for stars,
 * constellations, planets, Moon, Sun, 151 Deep-Sky Objects, active meteor shower
 * radiants, the Ecliptic, Celestial Equator, and Galactic Plane (Milky Way)
 * using `astronomy-engine`.
 */

import {
  Body,
  Equator,
  EquatorFromVector,
  Horizon,
  Illumination,
  MakeTime,
  MoonPhase,
  Observer,
  RotateVector,
  Rotation_EQJ_EQD,
  Spherical,
  VectorFromSphere,
} from 'astronomy-engine';

import {
  BRIGHT_STARS,
  CONSTELLATION_FIGURES,
  MILKY_WAY_GALACTIC_PLANE,
  bvToStarColor,
} from '@/data/bright-stars-constellations';
import deepSkyCatalog from '@/data/deep-sky-catalog.json';
import meteorShowers from '@/data/meteor-showers.json';
import { matchesCatalogFilters } from '@/lib/stargazer/catalog';
import type { StargazerEquipment } from '@/lib/stargazer/context';
import type { DeepSkyObject, MeteorShower } from '@/lib/stargazer/types';

// ============================================================================
// Types
// ============================================================================

export type SkyProjection = 'stereographic' | 'equidistant';

export type TwilightPhase =
  | 'day'
  | 'civil'
  | 'nautical'
  | 'astronomical'
  | 'night';

export interface ProjectedPoint {
  /** Normalized dome X in [-1, 1] for objects above horizon */
  x: number;
  /** Normalized dome Y in [-1, 1] for objects above horizon (+Y is bottom / facing direction) */
  y: number;
  altitude: number;
  azimuth: number;
}

export interface SkyStarPoint extends ProjectedPoint {
  id: string;
  name: string;
  bayer: string;
  con: string;
  ra: number;
  dec: number;
  mag: number;
  color: string;
}

export interface SkyConstellationSegment {
  abbr: string;
  name: string;
  from: ProjectedPoint;
  to: ProjectedPoint;
}

export interface SkyConstellationLabel extends ProjectedPoint {
  abbr: string;
  name: string;
}

export interface SkyPlanetPoint extends ProjectedPoint {
  id: string;
  name: string;
  magnitude: number;
  ra: number;
  dec: number;
  color: string;
  elongationDeg: number;
  hasRings: boolean;
  moonSeparationDeg: number;
}

export interface SkyMoonState extends ProjectedPoint {
  illuminationPct: number;
  phaseAngle: number;
  phaseName: string;
  ra: number;
  dec: number;
  /** Approximate bright-limb angle on the dome in radians for accurate crescent orientation */
  sunDirectionRad: number;
}

export interface SkySunState extends ProjectedPoint {
  twilightPhase: TwilightPhase;
  twilightLabel: string;
  skyTopColor: string;
  skyHorizonColor: string;
  /** 0 = bright day, 1 = deep astronomical night */
  starVisibilityFactor: number;
}

export interface SkyDeepSkyPoint extends ProjectedPoint {
  id: string;
  name: string;
  type: DeepSkyObject['type'];
  constellation: string;
  magnitude: number;
  ra: number;
  dec: number;
  size: string;
  distance: string;
  difficulty: DeepSkyObject['difficulty'];
  description: string;
  imagingTips: string;
  moonSeparationDeg: number;
}

export interface SkyRadiantPoint extends ProjectedPoint {
  id: string;
  name: string;
  zhr: number;
  speed: number;
  peak: string;
  constellation: string;
  daysFromPeak: number;
}

export interface SkyMilkyWayPoint extends ProjectedPoint {
  l: number;
  brightness: number;
}

export interface SkyDomeOptions {
  /** Compass azimuth placed at the bottom of the dome (180 = South at bottom / North at top) */
  headingDeg?: number;
  projection?: SkyProjection;
  /** Equipment filter for deep-sky objects */
  equipment?: StargazerEquipment | 'all';
  /** Maximum DSO count to keep dome uncluttered */
  maxDsoCount?: number;
}

export interface SkyDomeSnapshot {
  timestamp: number;
  lat: number;
  lon: number;
  headingDeg: number;
  projection: SkyProjection;
  sun: SkySunState;
  moon: SkyMoonState;
  planets: SkyPlanetPoint[];
  stars: SkyStarPoint[];
  constellationSegments: SkyConstellationSegment[];
  constellationLabels: SkyConstellationLabel[];
  deepSkyObjects: SkyDeepSkyPoint[];
  meteorRadiants: SkyRadiantPoint[];
  ecliptic: ProjectedPoint[];
  celestialEquator: ProjectedPoint[];
  milkyWay: SkyMilkyWayPoint[];
  galacticCoreAltitude: number;
}

export interface SkyInspectableTarget {
  kind: 'star' | 'planet' | 'moon' | 'dso' | 'radiant' | 'satellite';
  id: string;
  name: string;
  subtitle: string;
  altitude: number;
  azimuth: number;
  ra?: number;
  dec?: number;
  magnitude?: number;
  constellation?: string;
  moonSeparationDeg?: number;
  description?: string;
  imagingTips?: string;
  objectGuideId?: string;
  satelliteNoradId?: number;
}

export interface TransitSample {
  timeMs: number;
  altitude: number;
  azimuth: number;
}

// ============================================================================
// Constants
// ============================================================================

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const PLANET_META: ReadonlyArray<{
  body: Body;
  id: string;
  name: string;
  color: string;
  hasRings: boolean;
}> = [
  { body: Body.Mercury, id: 'planet-mercury', name: 'Mercury', color: '#c4b8a6', hasRings: false },
  { body: Body.Venus, id: 'planet-venus', name: 'Venus', color: '#fff2cc', hasRings: false },
  { body: Body.Mars, id: 'planet-mars', name: 'Mars', color: '#f97352', hasRings: false },
  { body: Body.Jupiter, id: 'planet-jupiter', name: 'Jupiter', color: '#f3d1a0', hasRings: false },
  { body: Body.Saturn, id: 'planet-saturn', name: 'Saturn', color: '#e9d38e', hasRings: true },
  { body: Body.Uranus, id: 'planet-uranus', name: 'Uranus', color: '#8ee5ee', hasRings: false },
  { body: Body.Neptune, id: 'planet-neptune', name: 'Neptune', color: '#5c8dff', hasRings: false },
];

const OBLIQUITY_RAD = 23.4392911 * DEG_TO_RAD;

// ============================================================================
// Geometry & Projection Helpers
// ============================================================================

/**
 * Project horizontal (altitude, azimuth) coordinates onto a normalized sky dome disk.
 * Looking up at the sky: when facing South (headingDeg = 180), South is at bottom (+Y),
 * North is at top (-Y), East is at left (-X), and West is at right (+X).
 */
export function projectAltAz(
  altitudeDeg: number,
  azimuthDeg: number,
  headingDeg = 180,
  projection: SkyProjection = 'stereographic',
): ProjectedPoint {
  const clampedAlt = Math.max(-89, Math.min(90, altitudeDeg));
  const zenithDeg = 90 - clampedAlt;

  const r =
    projection === 'equidistant'
      ? zenithDeg / 90
      : Math.tan((zenithDeg * DEG_TO_RAD) / 2);

  const relAzRad = (azimuthDeg - headingDeg) * DEG_TO_RAD;
  const x = r * Math.sin(relAzRad);
  const y = r * Math.cos(relAzRad);

  return { x, y, altitude: altitudeDeg, azimuth: ((azimuthDeg % 360) + 360) % 360 };
}

/**
 * Exact spherical angular separation (degrees) between two Alt/Az positions.
 */
export function angularSeparationDeg(
  alt1Deg: number,
  az1Deg: number,
  alt2Deg: number,
  az2Deg: number,
): number {
  const a1 = alt1Deg * DEG_TO_RAD;
  const a2 = alt2Deg * DEG_TO_RAD;
  const dAz = (az1Deg - az2Deg) * DEG_TO_RAD;
  const cosSep =
    Math.sin(a1) * Math.sin(a2) +
    Math.cos(a1) * Math.cos(a2) * Math.cos(dAz);
  return Math.acos(Math.max(-1, Math.min(1, cosSep))) * RAD_TO_DEG;
}

/**
 * Format decimal RA (hours) as `HHh MMm` for display.
 */
export function formatRa(raHours: number): string {
  const normalized = ((raHours % 24) + 24) % 24;
  const totalMinutes = Math.round(normalized * 60 + 1e-9);
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

/**
 * Format decimal Declination (degrees) as `+DD° MM'` for display.
 */
export function formatDec(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '−';
  const totalArcmin = Math.round(Math.abs(decDeg) * 60 + 1e-9);
  const d = Math.floor(totalArcmin / 60);
  const m = totalArcmin % 60;
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}'`;
}

function getMoonPhaseName(phaseAngle: number): string {
  const a = ((phaseAngle % 360) + 360) % 360;
  if (a < 22.5 || a >= 337.5) return 'New Moon';
  if (a < 67.5) return 'Waxing Crescent';
  if (a < 112.5) return 'First Quarter';
  if (a < 157.5) return 'Waxing Gibbous';
  if (a < 202.5) return 'Full Moon';
  if (a < 247.5) return 'Waning Gibbous';
  if (a < 292.5) return 'Last Quarter';
  return 'Waning Crescent';
}

/**
 * Determine twilight phase and physically inspired sky colors from solar altitude.
 */
export function classifyTwilight(sunAltDeg: number): {
  phase: TwilightPhase;
  label: string;
  skyTopColor: string;
  skyHorizonColor: string;
  starVisibilityFactor: number;
} {
  if (sunAltDeg >= 0) {
    return {
      phase: 'day',
      label: 'Daylight',
      skyTopColor: '#1d4d8f',
      skyHorizonColor: '#5b93d6',
      starVisibilityFactor: 0.08,
    };
  }
  if (sunAltDeg >= -6) {
    const t = Math.abs(sunAltDeg) / 6;
    return {
      phase: 'civil',
      label: 'Civil twilight',
      skyTopColor: t < 0.5 ? '#162d59' : '#101d42',
      skyHorizonColor: t < 0.5 ? '#c46a4a' : '#7a3f54',
      starVisibilityFactor: 0.18 + t * 0.27,
    };
  }
  if (sunAltDeg >= -12) {
    const t = (Math.abs(sunAltDeg) - 6) / 6;
    return {
      phase: 'nautical',
      label: 'Nautical twilight',
      skyTopColor: '#0a122a',
      skyHorizonColor: t < 0.5 ? '#263864' : '#182547',
      starVisibilityFactor: 0.45 + t * 0.33,
    };
  }
  if (sunAltDeg >= -18) {
    const t = (Math.abs(sunAltDeg) - 12) / 6;
    return {
      phase: 'astronomical',
      label: 'Astronomical twilight',
      skyTopColor: '#050816',
      skyHorizonColor: '#0f1933',
      starVisibilityFactor: 0.78 + t * 0.22,
    };
  }
  return {
    phase: 'night',
    label: 'Astronomical night',
    skyTopColor: '#030610',
    skyHorizonColor: '#0b1328',
    starVisibilityFactor: 1.0,
  };
}

/**
 * Fast J2000 (RA hours, Dec deg) -> Horizontal (Alt/Az) reusing precomputed EQJ->EQD matrix.
 */
function j2000ToAltAz(
  raHours: number,
  decDeg: number,
  astroTime: ReturnType<typeof MakeTime>,
  observer: Observer,
  rotEqjToEqd: ReturnType<typeof Rotation_EQJ_EQD>,
): { altitude: number; azimuth: number } {
  const vec = VectorFromSphere(new Spherical(decDeg, raHours * 15, 1), astroTime);
  const eqd = EquatorFromVector(RotateVector(rotEqjToEqd, vec));
  const hor = Horizon(astroTime, observer, eqd.ra, eqd.dec, 'normal');
  return { altitude: hor.altitude, azimuth: hor.azimuth };
}

const MONTH_ABBR_TO_INDEX: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function parseMonthDay(label: string): { month: number; day: number } | null {
  const match = /^\s*([A-Za-z]{3})[a-z]*\s+(\d{1,2})\s*$/.exec(label);
  if (!match) return null;
  const month = MONTH_ABBR_TO_INDEX[match[1]!.toLowerCase()];
  const day = Number(match[2]);
  if (!month || !Number.isInteger(day) || day < 1 || day > 31) return null;
  return { month, day };
}

/**
 * Determine whether `date` (UTC calendar date) falls within a meteor shower's
 * cataloged `[activeStart, activeEnd]` window, including ranges crossing New Year.
 */
export function isDateInShowerWindow(date: Date, activeStart: string, activeEnd: string): boolean {
  const start = parseMonthDay(activeStart);
  const end = parseMonthDay(activeEnd);
  if (!start || !end) return false;

  const cur = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  const s = start.month * 100 + start.day;
  const e = end.month * 100 + end.day;
  if (s <= e) {
    return cur >= s && cur <= e;
  }
  // Wraps across December -> January (e.g., Quadrantids Dec 28 – Jan 12)
  return cur >= s || cur <= e;
}

/**
 * Project a small spherical step (0.5°) along the Moon-to-Sun great circle through
 * `projectAltAz` so bright-limb orientation is exact in BOTH stereographic and equidistant modes.
 */
function computeProjectedSunDirectionRad(
  moonHor: { altitude: number; azimuth: number },
  sunHor: { altitude: number; azimuth: number },
  moonProj: ProjectedPoint,
  headingDeg: number,
  projection: SkyProjection,
): number {
  const mAlt = moonHor.altitude * DEG_TO_RAD;
  const sAlt = sunHor.altitude * DEG_TO_RAD;
  const mAz = moonHor.azimuth * DEG_TO_RAD;
  const sAz = sunHor.azimuth * DEG_TO_RAD;

  // Unit Cartesian vectors in local ENU-like Alt/Az frame (z = sin(alt))
  const mx = Math.cos(mAlt) * Math.sin(mAz);
  const my = Math.cos(mAlt) * Math.cos(mAz);
  const mz = Math.sin(mAlt);
  const sx = Math.cos(sAlt) * Math.sin(sAz);
  const sy = Math.cos(sAlt) * Math.cos(sAz);
  const sz = Math.sin(sAlt);

  // Component of Sun vector orthogonal to Moon vector (tangent along great circle toward Sun)
  const dot = mx * sx + my * sy + mz * sz;
  let tx = sx - dot * mx;
  let ty = sy - dot * my;
  let tz = sz - dot * mz;
  const tLen = Math.hypot(tx, ty, tz);
  if (tLen < 1e-6) return 0;
  tx /= tLen;
  ty /= tLen;
  tz /= tLen;

  // Step 0.5° along the great circle from Moon toward Sun
  const stepRad = 0.5 * DEG_TO_RAD;
  const cosStep = Math.cos(stepRad);
  const sinStep = Math.sin(stepRad);
  const nx = mx * cosStep + tx * sinStep;
  const ny = my * cosStep + ty * sinStep;
  const nz = Math.max(-1, Math.min(1, mz * cosStep + tz * sinStep));

  const stepAlt = Math.asin(nz) * RAD_TO_DEG;
  const stepAz = ((Math.atan2(nx, ny) * RAD_TO_DEG) + 360) % 360;
  const stepProj = projectAltAz(stepAlt, stepAz, headingDeg, projection);
  return Math.atan2(stepProj.y - moonProj.y, stepProj.x - moonProj.x);
}

function daysBetweenCalendarDay(date: Date, peakMonth: number, peakDay: number): number {
  const year = date.getUTCFullYear();
  const candidates = [
    Date.UTC(year - 1, peakMonth - 1, peakDay),
    Date.UTC(year, peakMonth - 1, peakDay),
    Date.UTC(year + 1, peakMonth - 1, peakDay),
  ];
  let best = Infinity;
  for (const c of candidates) {
    const diff = (date.getTime() - c) / 86400000;
    if (Math.abs(diff) < Math.abs(best)) best = diff;
  }
  return best;
}

// ============================================================================
// Main Sky Snapshot Computation
// ============================================================================

/**
 * Compute the complete Sky Dome state at a single instant and observer coordinate.
 * Fast enough (~2–4ms) to run interactively while scrubbing or animating in real time.
 */
export function computeSkySnapshot(
  lat: number,
  lon: number,
  time: Date,
  options: SkyDomeOptions = {},
): SkyDomeSnapshot {
  const headingDeg = options.headingDeg ?? 180;
  const projection = options.projection ?? 'stereographic';
  const equipment = options.equipment ?? 'all';
  const maxDsoCount = options.maxDsoCount ?? 36;

  const observer = new Observer(lat, lon, 0);
  const astroTime = MakeTime(time);
  const rotEqjToEqd = Rotation_EQJ_EQD(astroTime);

  // 1. Sun
  const sunEq = Equator(Body.Sun, astroTime, observer, true, true);
  const sunHor = Horizon(astroTime, observer, sunEq.ra, sunEq.dec, 'normal');
  const sunProj = projectAltAz(sunHor.altitude, sunHor.azimuth, headingDeg, projection);
  const twilight = classifyTwilight(sunHor.altitude);
  const sun: SkySunState = {
    ...sunProj,
    twilightPhase: twilight.phase,
    twilightLabel: twilight.label,
    skyTopColor: twilight.skyTopColor,
    skyHorizonColor: twilight.skyHorizonColor,
    starVisibilityFactor: twilight.starVisibilityFactor,
  };

  // 2. Moon (great-circle bright-limb direction projected accurately in both stereographic & equidistant modes)
  const moonEq = Equator(Body.Moon, astroTime, observer, true, true);
  const moonHor = Horizon(astroTime, observer, moonEq.ra, moonEq.dec, 'normal');
  const moonProj = projectAltAz(moonHor.altitude, moonHor.azimuth, headingDeg, projection);
  const moonIllum = Illumination(Body.Moon, astroTime);
  const phaseAngle = MoonPhase(astroTime);
  const sunDirectionRad = computeProjectedSunDirectionRad(
    moonHor,
    sunHor,
    moonProj,
    headingDeg,
    projection,
  );
  const moon: SkyMoonState = {
    ...moonProj,
    illuminationPct: Math.round(moonIllum.phase_fraction * 1000) / 10,
    phaseAngle,
    phaseName: getMoonPhaseName(phaseAngle),
    ra: moonEq.ra,
    dec: moonEq.dec,
    sunDirectionRad,
  };

  // 3. Planets
  const planets: SkyPlanetPoint[] = [];
  for (const meta of PLANET_META) {
    const eq = Equator(meta.body, astroTime, observer, true, true);
    const hor = Horizon(astroTime, observer, eq.ra, eq.dec, 'normal');
    if (hor.altitude < -2) continue;
    const illum = Illumination(meta.body, astroTime);
    const proj = projectAltAz(hor.altitude, hor.azimuth, headingDeg, projection);
    planets.push({
      ...proj,
      id: meta.id,
      name: meta.name,
      magnitude: Math.round(illum.mag * 100) / 100,
      ra: eq.ra,
      dec: eq.dec,
      color: meta.color,
      elongationDeg: Math.round(angularSeparationDeg(hor.altitude, hor.azimuth, sunHor.altitude, sunHor.azimuth) * 10) / 10,
      hasRings: meta.hasRings,
      moonSeparationDeg: Math.round(angularSeparationDeg(hor.altitude, hor.azimuth, moonHor.altitude, moonHor.azimuth) * 10) / 10,
    });
  }

  // 4. Bright Stars (project all stars, keep map for constellations)
  const starMap = new Map<string, SkyStarPoint>();
  const stars: SkyStarPoint[] = [];
  for (const s of BRIGHT_STARS) {
    const hor = j2000ToAltAz(s.ra, s.dec, astroTime, observer, rotEqjToEqd);
    const proj = projectAltAz(hor.altitude, hor.azimuth, headingDeg, projection);
    const point: SkyStarPoint = {
      ...proj,
      id: s.id,
      name: s.name,
      bayer: s.bayer,
      con: s.con,
      ra: s.ra,
      dec: s.dec,
      mag: s.mag,
      color: bvToStarColor(s.bv),
    };
    starMap.set(s.id, point);
    if (hor.altitude >= -1) {
      stars.push(point);
    }
  }

  // 5. Constellation stick figures & labels
  const constellationSegments: SkyConstellationSegment[] = [];
  const constellationLabels: SkyConstellationLabel[] = [];
  for (const fig of CONSTELLATION_FIGURES) {
    let anyAbove = false;
    for (const [fromId, toId] of fig.lines) {
      const from = starMap.get(fromId);
      const to = starMap.get(toId);
      if (!from || !to) continue;
      if (from.altitude < -8 && to.altitude < -8) continue;
      if (from.altitude > 0 || to.altitude > 0) anyAbove = true;
      constellationSegments.push({
        abbr: fig.abbr,
        name: fig.name,
        from,
        to,
      });
    }
    if (anyAbove) {
      const labelHor = j2000ToAltAz(fig.labelRa, fig.labelDec, astroTime, observer, rotEqjToEqd);
      if (labelHor.altitude > 4) {
        const labelProj = projectAltAz(labelHor.altitude, labelHor.azimuth, headingDeg, projection);
        constellationLabels.push({ ...labelProj, abbr: fig.abbr, name: fig.name });
      }
    }
  }

  // 6. Deep Sky Objects from 151-object catalog
  const catalog = deepSkyCatalog as DeepSkyObject[];
  const visibleDso: SkyDeepSkyPoint[] = [];
  for (const obj of catalog) {
    if (!matchesCatalogFilters(obj, '', 'all', equipment)) continue;
    const hor = j2000ToAltAz(obj.ra, obj.dec, astroTime, observer, rotEqjToEqd);
    if (hor.altitude < 5) continue;
    const proj = projectAltAz(hor.altitude, hor.azimuth, headingDeg, projection);
    visibleDso.push({
      ...proj,
      id: obj.id,
      name: obj.name,
      type: obj.type,
      constellation: obj.constellation,
      magnitude: obj.magnitude,
      ra: obj.ra,
      dec: obj.dec,
      size: obj.size,
      distance: obj.distance,
      difficulty: obj.difficulty,
      description: obj.description,
      imagingTips: obj.imagingTips,
      moonSeparationDeg: Math.round(angularSeparationDeg(hor.altitude, hor.azimuth, moonHor.altitude, moonHor.azimuth) * 10) / 10,
    });
  }
  visibleDso.sort((a, b) => a.magnitude - b.magnitude || b.altitude - a.altitude);
  const deepSkyObjects = visibleDso.slice(0, maxDsoCount);

  // 7. Active Meteor Shower Radiants gated by cataloged [activeStart, activeEnd] dates
  const meteorRadiants: SkyRadiantPoint[] = [];
  for (const shower of meteorShowers as MeteorShower[]) {
    if (!isDateInShowerWindow(time, shower.activeStart, shower.activeEnd)) continue;
    const daysFromPeak = daysBetweenCalendarDay(time, shower.peakMonth, shower.peakDay);
    const hor = j2000ToAltAz(shower.radiantRA, shower.radiantDec, astroTime, observer, rotEqjToEqd);
    if (hor.altitude < 2) continue;
    const proj = projectAltAz(hor.altitude, hor.azimuth, headingDeg, projection);
    meteorRadiants.push({
      ...proj,
      id: `radiant-${shower.name.toLowerCase().replace(/\s+/g, '-')}`,
      name: `${shower.name} Radiant`,
      zhr: shower.zhr,
      speed: shower.speed,
      peak: shower.peak,
      constellation: shower.radiantConstellation,
      daysFromPeak: Math.round(daysFromPeak),
    });
  }

  // 8. Ecliptic & Celestial Equator polylines (72 points each = 5° steps)
  const ecliptic: ProjectedPoint[] = [];
  const celestialEquator: ProjectedPoint[] = [];
  for (let i = 0; i < 72; i++) {
    const lonRad = (i * 5) * DEG_TO_RAD;
    const decEcl = Math.asin(Math.sin(OBLIQUITY_RAD) * Math.sin(lonRad)) * RAD_TO_DEG;
    const raEcl =
      (((Math.atan2(Math.cos(OBLIQUITY_RAD) * Math.sin(lonRad), Math.cos(lonRad)) * RAD_TO_DEG) + 360) % 360) / 15;
    const eclHor = j2000ToAltAz(raEcl, decEcl, astroTime, observer, rotEqjToEqd);
    ecliptic.push(projectAltAz(eclHor.altitude, eclHor.azimuth, headingDeg, projection));

    const eqHor = j2000ToAltAz(i / 3, 0, astroTime, observer, rotEqjToEqd);
    celestialEquator.push(projectAltAz(eqHor.altitude, eqHor.azimuth, headingDeg, projection));
  }

  // 9. Galactic Plane (Milky Way arch)
  const milkyWay: SkyMilkyWayPoint[] = [];
  let galacticCoreAltitude = -90;
  for (const pt of MILKY_WAY_GALACTIC_PLANE) {
    const hor = j2000ToAltAz(pt.ra, pt.dec, astroTime, observer, rotEqjToEqd);
    if (pt.l === 0) galacticCoreAltitude = Math.round(hor.altitude * 10) / 10;
    const proj = projectAltAz(hor.altitude, hor.azimuth, headingDeg, projection);
    milkyWay.push({ ...proj, l: pt.l, brightness: pt.brightness });
  }

  return {
    timestamp: time.getTime(),
    lat,
    lon,
    headingDeg,
    projection,
    sun,
    moon,
    planets,
    stars,
    constellationSegments,
    constellationLabels,
    deepSkyObjects,
    meteorRadiants,
    ecliptic,
    celestialEquator,
    milkyWay,
    galacticCoreAltitude,
  };
}

// ============================================================================
// Altitude-vs-Time Transit Curve Computation
// ============================================================================

export type TransitTargetSpec =
  | { kind: 'body'; body: Body }
  | { kind: 'equatorial'; ra: number; dec: number };

/**
 * Sample altitude and azimuth across a time interval (e.g. sunset to sunrise)
 * to draw smooth transit arcs for Moon, planets, stars, or Deep-Sky Objects.
 */
export function computeTransitCurve(
  target: TransitTargetSpec,
  lat: number,
  lon: number,
  startMs: number,
  endMs: number,
  steps = 48,
): TransitSample[] {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || steps < 2) {
    return [];
  }
  const observer = new Observer(lat, lon, 0);
  const samples: TransitSample[] = [];
  const stepMs = (endMs - startMs) / (steps - 1);

  for (let i = 0; i < steps; i++) {
    const timeMs = Math.round(startMs + i * stepMs);
    const astroTime = MakeTime(new Date(timeMs));
    let hor: { altitude: number; azimuth: number };

    if (target.kind === 'body') {
      const eq = Equator(target.body, astroTime, observer, true, true);
      const h = Horizon(astroTime, observer, eq.ra, eq.dec, 'normal');
      hor = { altitude: h.altitude, azimuth: h.azimuth };
    } else {
      const rot = Rotation_EQJ_EQD(astroTime);
      hor = j2000ToAltAz(target.ra, target.dec, astroTime, observer, rot);
    }

    samples.push({
      timeMs,
      altitude: Math.round(hor.altitude * 10) / 10,
      azimuth: Math.round(hor.azimuth * 10) / 10,
    });
  }
  return samples;
}

/**
 * Resolve a planet display name ('Jupiter', 'Moon', etc.) into an `astronomy-engine` Body.
 */
export function bodyFromName(name: string): Body | null {
  const map: Record<string, Body> = {
    Sun: Body.Sun,
    Moon: Body.Moon,
    Mercury: Body.Mercury,
    Venus: Body.Venus,
    Mars: Body.Mars,
    Jupiter: Body.Jupiter,
    Saturn: Body.Saturn,
    Uranus: Body.Uranus,
    Neptune: Body.Neptune,
  };
  return map[name] ?? null;
}
