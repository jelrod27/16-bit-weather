/**
 * Unified Aurora Opportunity & Tonight's Best Observing Window Planner
 *
 * Bridges NOAA SWPC geomagnetic data (`kp-scale`, `kp`, `swpc-solar-wind`),
 * geomagnetic dipole coordinates, astronomical darkness, Open-Meteo cloud cover,
 * and multi-satellite passes into honest, location-aware mission recommendations.
 */

import { Body, Equator, Horizon, MakeTime, Observer } from 'astronomy-engine';
import { kpLevel, viewlineFor } from '@/lib/space-weather/kp-scale';
import {
  formatPassDuration,
  type SatellitePassDetail,
} from '@/lib/stargazer/satellite-types';
import type { HourlyCondition, StargazerForecast } from '@/lib/stargazer/types';

// ============================================================================
// Types
// ============================================================================

export interface KpForecastBlock {
  /** Start of the 3-hour UTC block (ISO string) */
  timeTag: string;
  timeMs: number;
  kp: number;
}

export interface AuroraWindowApiPayload {
  generatedAt: string;
  lat: number;
  lon: number;
  hemisphere: 'north' | 'south';
  geomagneticLatDeg: number;
  kp: {
    current: number | null;
    currentTimeTag: string | null;
    isEstimate: boolean;
    stormLabel: string | null;
    forecastPeak24h: number | null;
    forecastBlocks: KpForecastBlock[];
  };
  viewline: {
    latitude: number;
    places: string;
    description: string;
  } | null;
  solarWind: {
    available: boolean;
    speedKmS: number | null;
    bzNt: number | null;
    densityPcm3: number | null;
    timeTag: string | null;
    southwardBoost: boolean;
  };
  availability: 'ready' | 'partial' | 'unavailable';
  source: string;
}

export type AuroraRating =
  | 'strong'
  | 'favorable'
  | 'possible_horizon'
  | 'unlikely'
  | 'unavailable';

export interface HourlyAuroraAssessment {
  timeMs: number;
  kpUsed: number | null;
  cloudCoverPct: number | null;
  isDark: boolean;
  rating: AuroraRating;
  /** 0-100 composite aurora viewing index (null when Kp or clouds unavailable) */
  score: number | null;
  /** Direction to look (N in northern hemisphere, S in southern) */
  lookDirection: 'North' | 'South';
  /** Estimated max horizon elevation of auroral arc in degrees (0 = below horizon) */
  estimatedArcElevationDeg: number;
  /** Rough Kp threshold needed for horizon visibility from this magnetic latitude */
  kpNeededForHorizon: number;
  summary: string;
}

export interface MissionWindow {
  kind: 'stargazing' | 'astrophotography' | 'aurora' | 'satellite';
  title: string;
  status: 'recommended' | 'marginal' | 'unlikely' | 'unavailable';
  startMs: number | null;
  endMs: number | null;
  jumpToMs: number | null;
  headline: string;
  detail: string;
  scoreLabel: string;
  /** Associated satellite pass ID when kind === 'satellite' */
  passId?: string;
}

// ============================================================================
// Geomagnetic Dipole Latitude
// ============================================================================

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
// IGRF centered-dipole North Geomagnetic Pole (~80.7°N, 72.7°W)
const MAG_POLE_LAT_RAD = 80.7 * DEG;
const MAG_POLE_LON_RAD = -72.7 * DEG;

/**
 * Centered-dipole geomagnetic latitude in degrees (-90..+90).
 * Explains why e.g. Minnesota (47°N geographic) sits near ~56°N geomagnetic
 * while Rome (42°N) sits near ~41°N geomagnetic.
 */
export function computeGeomagneticLatitude(latDeg: number, lonDeg: number): number {
  const lat = Math.max(-90, Math.min(90, latDeg)) * DEG;
  const lon = lonDeg * DEG;
  const sinMagLat =
    Math.sin(lat) * Math.sin(MAG_POLE_LAT_RAD) +
    Math.cos(lat) * Math.cos(MAG_POLE_LAT_RAD) * Math.cos(lon - MAG_POLE_LON_RAD);
  const magLat = Math.asin(Math.max(-1, Math.min(1, sinMagLat))) * RAD;
  return Math.round(magLat * 10) / 10;
}

/**
 * Approximate equatorward auroral oval overhead boundary in geomagnetic latitude
 * as a function of planetary Kp (Feldstein-Starkov inspired linear model).
 */
export function auroralOvalOverheadMagLat(kp: number): number {
  const clamped = Math.max(0, Math.min(9, kp));
  return Math.max(46, 67.5 - 2.35 * clamped);
}

/**
 * Minimum Kp roughly needed for aurora to appear low on the poleward horizon
 * (~8° equatorward of the overhead auroral curtain at ~150-250 km altitude).
 */
export function kpNeededForHorizonVisibility(absGeomagneticLatDeg: number): number {
  const overheadNeeded = absGeomagneticLatDeg + 8;
  const kp = (67.5 - overheadNeeded) / 2.35;
  return Math.max(1, Math.min(9, Math.ceil(kp)));
}

// ============================================================================
// Hour-by-Hour Aurora Evaluator
// ============================================================================

/**
 * Match an observing instant to the corresponding 3-hour SWPC Kp forecast block,
 * falling back to current Kp ONLY when the stored observation itself is within
 * 3 hours of BOTH `instantMs` and `nowMs`. Never substitutes the 24h peak Kp.
 */
export function resolveKpForInstant(
  instantMs: number,
  aurora: AuroraWindowApiPayload | null,
  nowMs: number = Date.now(),
): number | null {
  if (!aurora) return null;
  const threeHoursMs = 3 * 3600_000;
  for (const block of aurora.kp.forecastBlocks) {
    if (instantMs >= block.timeMs && instantMs < block.timeMs + threeHoursMs) {
      return block.kp;
    }
  }
  if (aurora.kp.current !== null) {
    const obsMs = aurora.kp.currentTimeTag ? Date.parse(aurora.kp.currentTimeTag) : NaN;
    if (
      Number.isFinite(obsMs) &&
      Math.abs(instantMs - obsMs) <= threeHoursMs &&
      Math.abs(nowMs - obsMs) <= threeHoursMs
    ) {
      return aurora.kp.current;
    }
  }
  return null;
}

function isSunBelowCivilTwilight(lat: number, lon: number, timeMs: number): boolean {
  const observer = new Observer(lat, lon, 0);
  const astroTime = MakeTime(new Date(timeMs));
  const eq = Equator(Body.Sun, astroTime, observer, true, true);
  const hor = Horizon(astroTime, observer, eq.ra, eq.dec, 'normal');
  return hor.altitude <= -6;
}

/**
 * Evaluate honest aurora viewing opportunity for a single observing hour.
 */
export function evaluateHourlyAurora(params: {
  timeMs: number;
  lat: number;
  lon: number;
  cloudCoverPct: number | null;
  isDark: boolean;
  aurora: AuroraWindowApiPayload | null;
  moonIlluminationPct: number;
  nowMs?: number;
}): HourlyAuroraAssessment {
  const { timeMs, lat, lon, cloudCoverPct, isDark, aurora, moonIlluminationPct, nowMs = Date.now() } = params;
  const magLat = aurora?.geomagneticLatDeg ?? computeGeomagneticLatitude(lat, lon);
  const absMagLat = Math.abs(magLat);
  const lookDirection: 'North' | 'South' = lat >= 0 ? 'North' : 'South';
  const kpNeeded = kpNeededForHorizonVisibility(absMagLat);

  const kpUsed = resolveKpForInstant(timeMs, aurora, nowMs);
  if (kpUsed === null) {
    return {
      timeMs,
      kpUsed: null,
      cloudCoverPct,
      isDark,
      rating: 'unavailable',
      score: null,
      lookDirection,
      estimatedArcElevationDeg: 0,
      kpNeededForHorizon: kpNeeded,
      summary: 'Live NOAA Kp data unavailable.',
    };
  }

  // Anchor real-time southward IMF Bz boost to the actual solar-wind sample timestamp
  const swSampleMs = aurora?.solarWind.timeTag ? Date.parse(aurora.solarWind.timeTag) : NaN;
  const swFresh =
    Number.isFinite(swSampleMs) &&
    Math.abs(timeMs - swSampleMs) <= 2 * 3600_000 &&
    Math.abs(nowMs - swSampleMs) <= 2 * 3600_000;
  const bzBoost = swFresh && aurora?.solarWind.southwardBoost ? 0.6 : 0;
  const effectiveKp = Math.min(9, kpUsed + bzBoost);

  const ovalLat = auroralOvalOverheadMagLat(effectiveKp);
  const horizonLat = ovalLat - 8; // ~150-250km altitude aurora visible ~8° equatorward
  const marginAboveHorizonDeg = absMagLat - horizonLat;

  // Estimate elevation angle of auroral arc toward poleward horizon
  let estimatedArcElevationDeg = 0;
  if (absMagLat >= ovalLat) {
    estimatedArcElevationDeg = Math.min(90, Math.round(45 + (absMagLat - ovalLat) * 5));
  } else if (marginAboveHorizonDeg > 0) {
    estimatedArcElevationDeg = Math.round((marginAboveHorizonDeg / 8) * 45);
  }

  const level = kpLevel(kpUsed);
  const vl = viewlineFor(kpUsed, lat >= 0 ? 'north' : 'south');

  if (!isDark) {
    return {
      timeMs,
      kpUsed,
      cloudCoverPct,
      isDark: false,
      rating: 'unlikely',
      score: 0,
      lookDirection,
      estimatedArcElevationDeg,
      kpNeededForHorizon: kpNeeded,
      summary: `Sky is too bright for aurora (${level.storm}, Kp ${kpUsed.toFixed(1)}).`,
    };
  }

  // Base geomagnetic reach score (0-100)
  let geoScore = 0;
  if (absMagLat >= ovalLat) {
    geoScore = 95;
  } else if (marginAboveHorizonDeg >= 4) {
    geoScore = 70 + ((marginAboveHorizonDeg - 4) / 4) * 25;
  } else if (marginAboveHorizonDeg >= 0) {
    geoScore = 30 + (marginAboveHorizonDeg / 4) * 40;
  } else if (marginAboveHorizonDeg >= -3) {
    geoScore = Math.max(5, 30 + marginAboveHorizonDeg * 8);
  } else {
    geoScore = 0;
  }

  const cloudPenalty = cloudCoverPct === null ? 0.5 : Math.max(0.05, 1 - (cloudCoverPct / 100) * 0.95);
  const moonPenalty = 1 - (moonIlluminationPct / 100) * 0.2;
  const finalScore = cloudCoverPct === null ? null : Math.round(geoScore * cloudPenalty * moonPenalty);

  let rating: AuroraRating;
  let summary: string;

  if (marginAboveHorizonDeg < -1) {
    rating = 'unlikely';
    summary = `Kp ${kpUsed.toFixed(1)} (${level.storm}) keeps the viewline near ${vl?.latitude ?? Math.round(horizonLat)}°${lat >= 0 ? 'N' : 'S'}. Your magnetic latitude (${Math.abs(magLat).toFixed(1)}°${magLat >= 0 ? 'N' : 'S'}) typically needs Kp ${kpNeeded}+.`;
  } else if (cloudCoverPct === null) {
    rating = 'unavailable';
    summary = `Geomagnetic reach is near your latitude (Kp ${kpUsed.toFixed(1)}, ${level.storm}), but hourly cloud cover is unavailable to confirm visibility.`;
  } else if (cloudCoverPct >= 75) {
    rating = 'unlikely';
    summary = `Geomagnetic reach is favorable (Kp ${kpUsed.toFixed(1)}), but ${Math.round(cloudCoverPct)}% cloud cover blocks the ${lookDirection.toLowerCase()} horizon.`;
  } else if (finalScore !== null && finalScore >= 68) {
    rating = 'strong';
    summary = `Strong aurora window! Kp ${kpUsed.toFixed(1)} (${level.storm}) reaches ${Math.abs(magLat).toFixed(1)}°${magLat >= 0 ? 'N' : 'S'} mag lat with ${Math.round(cloudCoverPct)}% clouds — watch ${lookDirection} up to ~${estimatedArcElevationDeg}° high.`;
  } else if (finalScore !== null && finalScore >= 40) {
    rating = 'favorable';
    summary = `Favorable aurora watch: Kp ${kpUsed.toFixed(1)} (${level.storm}) with ${Math.round(cloudCoverPct)}% clouds — scan low on the ${lookDirection} horizon (~${Math.max(5, estimatedArcElevationDeg)}°).`;
  } else {
    rating = 'possible_horizon';
    summary = `Marginal horizon chance at Kp ${kpUsed.toFixed(1)} — clear ${lookDirection.toLowerCase()} horizon and camera long-exposure recommended.`;
  }

  return {
    timeMs,
    kpUsed,
    cloudCoverPct,
    isDark: true,
    rating,
    score: finalScore,
    lookDirection,
    estimatedArcElevationDeg,
    kpNeededForHorizon: kpNeeded,
    summary,
  };
}

// ============================================================================
// Unified 4-Mission "Tonight's Best Windows" Planner
// ============================================================================

/**
 * Look up local forecasted cloud cover percentage closest to a target timestamp.
 */
export function cloudCoverAtTime(
  hourlyConditions: ReadonlyArray<HourlyCondition>,
  timeMs: number,
): number | null {
  let closest: HourlyCondition | null = null;
  let bestDiff = Infinity;
  for (const h of hourlyConditions) {
    const t = typeof h.time === 'string' ? Date.parse(h.time) : h.time.getTime();
    const diff = Math.abs(t - timeMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = h;
    }
  }
  // Only match if within 90 minutes
  if (!closest || bestDiff > 90 * 60_000) return null;
  return closest.cloudCover;
}

/**
 * Rank tonight's top observing windows across 4 distinct goals:
 * 1. Visual Stargazing (clearest dark hour for eyes/binoculars)
 * 2. Astrophotography (best composite photography window)
 * 3. Aurora Watch (best geomagnetic + darkness + cloud overlap)
 * 4. Top Satellite Pass (brightest sunlit high-elevation pass with low clouds)
 */
export function buildMissionWindows(params: {
  forecast: StargazerForecast;
  aurora: AuroraWindowApiPayload | null;
  satellitePasses: ReadonlyArray<SatellitePassDetail>;
  nowMs?: number;
}): MissionWindow[] {
  const { forecast, aurora, satellitePasses, nowMs = Date.now() } = params;
  const darkStartMs = new Date(forecast.darkWindow.astronomicalDusk).getTime();
  const darkEndMs = new Date(forecast.darkWindow.astronomicalDawn).getTime();
  const hasDarkness = forecast.darkWindow.status !== 'none' && darkEndMs > darkStartMs;

  const hours = (forecast.hourlyConditions ?? []).map((h) => ({
    ...h,
    timeMs: typeof h.time === 'string' ? Date.parse(h.time) : h.time.getTime(),
  }));

  // 1. Visual Stargazing Window (strictly inside astronomical darkness)
  const darkHours = hasDarkness
    ? hours.filter((h) => h.timeMs >= darkStartMs && h.timeMs < darkEndMs)
    : [];
  const futureDarkHours = darkHours.filter((h) => h.timeMs >= nowMs - 3600_000 && h.cloudCover !== null);

  let stargazingWindow: MissionWindow;
  if (!hasDarkness) {
    stargazingWindow = {
      kind: 'stargazing',
      title: 'Visual Stargazing',
      status: 'unlikely',
      startMs: null,
      endMs: null,
      jumpToMs: null,
      headline: 'No astronomical night tonight',
      detail: 'Sun stays above -18°; focus on the Moon and bright planets after sunset.',
      scoreLabel: 'Twilight only',
    };
  } else if (futureDarkHours.length === 0) {
    stargazingWindow = {
      kind: 'stargazing',
      title: 'Visual Stargazing',
      status: 'unavailable',
      startMs: darkStartMs,
      endMs: darkEndMs,
      jumpToMs: darkStartMs,
      headline: 'Cloud forecast unavailable',
      detail: 'Hourly cloud data missing; dark window geometry still available on the dome.',
      scoreLabel: 'No weather',
    };
  } else {
    const sorted = [...futureDarkHours].sort(
      (a, b) => (a.cloudCover ?? 100) - (b.cloudCover ?? 100) || (b.hourlyScore ?? 0) - (a.hourlyScore ?? 0),
    );
    const best = sorted[0]!;
    const cc = Math.round(best.cloudCover ?? 100);
    const clampedEndMs = Math.min(best.timeMs + 3600_000, darkEndMs);
    stargazingWindow = {
      kind: 'stargazing',
      title: 'Visual Stargazing',
      status: cc <= 30 ? 'recommended' : cc <= 65 ? 'marginal' : 'unlikely',
      startMs: best.timeMs,
      endMs: clampedEndMs,
      jumpToMs: best.timeMs,
      headline: cc <= 25 ? `Clear skies (${cc}% clouds)` : `${cc}% forecasted cloud cover`,
      detail:
        best.dewRisk === 'high'
          ? 'Lowest cloud hour tonight — bring dew shields or a lens warmer.'
          : 'Clearest upcoming dark hour for constellations, planets, and binocular targets.',
      scoreLabel: `${Math.max(0, 100 - cc)}% clear`,
    };
  }

  // 2. Astrophotography Window
  let astroWindow: MissionWindow;
  if (forecast.bestWindow && forecast.score.overall !== null) {
    const sMs = new Date(forecast.bestWindow.startTime).getTime();
    const eMs = new Date(forecast.bestWindow.endTime).getTime();
    const sc = Math.round(forecast.bestWindow.score);
    astroWindow = {
      kind: 'astrophotography',
      title: 'Deep-Sky & Imaging',
      status: sc >= 65 ? 'recommended' : sc >= 40 ? 'marginal' : 'unlikely',
      startMs: sMs,
      endMs: eMs,
      jumpToMs: Math.round((sMs + eMs) / 2),
      headline: `${forecast.bestWindow.label} (${sc}/100)`,
      detail: forecast.limitingFactor
        ? `Main limit: ${forecast.limitingFactor.category} (${forecast.limitingFactor.label.toLowerCase()}).`
        : `Moon ${Math.round(forecast.moon.illumination)}% lit; optimal 3-hour dark imaging stretch.`,
      scoreLabel: `${sc}/100`,
    };
  } else {
    astroWindow = {
      kind: 'astrophotography',
      title: 'Deep-Sky & Imaging',
      status: 'unavailable',
      startMs: hasDarkness ? darkStartMs : null,
      endMs: hasDarkness ? darkEndMs : null,
      jumpToMs: hasDarkness ? Math.round((darkStartMs + darkEndMs) / 2) : null,
      headline: forecast.score.label,
      detail: forecast.score.summary,
      scoreLabel: '--/100',
    };
  }

  // 3. Aurora Watch Window (future hours aligned with solar depression <= -6°)
  const futureAuroraHours = hours.filter((h) => h.timeMs >= nowMs - 3600_000);
  const auroraAssessments: HourlyAuroraAssessment[] = futureAuroraHours.map((h) =>
    evaluateHourlyAurora({
      timeMs: h.timeMs,
      lat: forecast.location.lat,
      lon: forecast.location.lon,
      cloudCoverPct: h.cloudCover,
      isDark: isSunBelowCivilTwilight(forecast.location.lat, forecast.location.lon, h.timeMs),
      aurora,
      moonIlluminationPct: forecast.moon.illumination,
      nowMs,
    }),
  );

  let auroraWindow: MissionWindow;
  if (!aurora || aurora.availability === 'unavailable') {
    auroraWindow = {
      kind: 'aurora',
      title: 'Aurora Watch',
      status: 'unavailable',
      startMs: null,
      endMs: null,
      jumpToMs: null,
      headline: 'NOAA Kp feed unavailable',
      detail: 'Could not load current geomagnetic index. Retry or check Space Weather.',
      scoreLabel: 'Unavailable',
    };
  } else {
    const scoredAssessments = auroraAssessments.filter((a) => a.rating !== 'unavailable');
    const bestAurora = [...scoredAssessments].sort(
      (a, b) => (b.score ?? -1) - (a.score ?? -1),
    )[0] ?? auroraAssessments[0];
    const peakKp = aurora.kp.forecastPeak24h ?? aurora.kp.current;
    const statusMap: Record<AuroraRating, MissionWindow['status']> = {
      strong: 'recommended',
      favorable: 'recommended',
      possible_horizon: 'marginal',
      unlikely: 'unlikely',
      unavailable: 'unavailable',
    };

    auroraWindow = {
      kind: 'aurora',
      title: 'Aurora Watch',
      status: bestAurora ? statusMap[bestAurora.rating] : 'unavailable',
      startMs: bestAurora ? bestAurora.timeMs : null,
      endMs: bestAurora ? bestAurora.timeMs + 3600_000 : null,
      jumpToMs: bestAurora ? bestAurora.timeMs : null,
      headline:
        peakKp !== null
          ? `Kp ${peakKp.toFixed(1)} · ${kpLevel(peakKp).storm}`
          : 'Kp data pending',
      detail: bestAurora
        ? bestAurora.summary
        : `Magnetic latitude ${Math.abs(aurora.geomagneticLatDeg).toFixed(1)}°${aurora.geomagneticLatDeg >= 0 ? 'N' : 'S'}; no upcoming forecast hours available.`,
      scoreLabel:
        bestAurora?.score !== null && bestAurora?.score !== undefined
          ? `${bestAurora.score}/100`
          : peakKp !== null
            ? `Kp ${peakKp.toFixed(1)}`
            : '--',
    };
  }

  // 4. Best Upcoming Satellite Pass
  const upcomingPasses = satellitePasses.filter((p) => p.setTimeMs >= nowMs && p.visibilityKind === 'visible');
  let satWindow: MissionWindow;
  if (upcomingPasses.length === 0) {
    satWindow = {
      kind: 'satellite',
      title: 'Bright Satellite Pass',
      status: 'unlikely',
      startMs: null,
      endMs: null,
      jumpToMs: null,
      headline: 'No sunlit passes in next 48h',
      detail: 'Check back in a day as orbital daylight geometry shifts into twilight.',
      scoreLabel: 'None soon',
    };
  } else {
    // Score each pass by elevation, brightness, and local cloud cover
    const ranked = upcomingPasses
      .map((pass) => {
        const cc = cloudCoverAtTime(forecast.hourlyConditions, pass.maxTimeMs);
        const cloudBonus = cc === null ? 0 : (100 - cc) * 0.4;
        const brightBonus = pass.bestMagnitude !== null ? Math.max(0, (4 - pass.bestMagnitude) * 10) : 0;
        const score = pass.maxElevation + brightBonus + cloudBonus;
        return { pass, cc, score };
      })
      .sort((a, b) => b.score - a.score);

    const top = ranked[0]!;
    const ccText = top.cc !== null ? ` · ${Math.round(top.cc)}% clouds` : '';
    const magText = top.pass.bestMagnitude !== null ? `mag ${top.pass.bestMagnitude.toFixed(1)}` : '';
    satWindow = {
      kind: 'satellite',
      title: 'Bright Satellite Pass',
      status: top.cc !== null && top.cc > 75 ? 'marginal' : 'recommended',
      startMs: top.pass.riseTimeMs,
      endMs: top.pass.setTimeMs,
      jumpToMs: top.pass.maxTimeMs,
      headline: `${top.pass.shortName} · ${top.pass.maxElevation}° peak`,
      detail: `${top.pass.riseDirection} → ${top.pass.setDirection} (${formatPassDuration(top.pass.sunlitDurationSec)} sunlit${magText ? `, ${magText}` : ''}${ccText}).`,
      scoreLabel: `${top.pass.maxElevation}° max`,
      passId: top.pass.id,
    };
  }

  return [stargazingWindow, astroWindow, auroraWindow, satWindow];
}
