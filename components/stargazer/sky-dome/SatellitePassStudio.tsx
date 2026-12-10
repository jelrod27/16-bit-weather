'use client';

/**
 * Multi-Satellite Pass Studio & Live 2D Earth Ground-Track Visualizer
 *
 * Displays curated bright satellites (ISS, Tiangong, Hubble, NOAA 19, Sentinel-2A, Landsat 9),
 * live orbital telemetry, antimeridian-split 1-orbit SVG ground track with visibility footprint,
 * pass-by-pass cloud cover & Earth-shadow eclipse badges, pass playback, and .ics calendar export.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Play, Plus, RefreshCw, Satellite as SatelliteIcon } from 'lucide-react';
import {
  formatPassDuration,
  interpolateLiveSatelliteState,
  SATELLITE_CATALOG,
  type LiveSatelliteState,
  type SatelliteFleetResponse,
  type SatellitePassDetail,
} from '@/lib/stargazer/satellite-types';
import { cloudCoverAtTime } from '@/lib/stargazer/aurora-planner';
import { formatDate, formatTime } from '@/lib/stargazer/format';
import { buildObservingIcs, triggerTextDownload } from '@/lib/stargazer/session-export';
import { useTheme } from '@/components/theme-provider';
import { isLightTheme } from '@/lib/theme-config';
import type { HourlyCondition } from '@/lib/stargazer/types';
import { cn } from '@/lib/utils';

export interface SatellitePassStudioProps {
  fleet: SatelliteFleetResponse | null;
  status: 'loading' | 'ready' | 'unavailable';
  onRetry: () => void;
  lat: number;
  lon: number;
  locationLabel: string;
  timeZone?: string;
  hourlyConditions: ReadonlyArray<HourlyCondition>;
  highlightedPassId: string | null;
  nightVision: boolean;
  onSelectPass: (pass: SatellitePassDetail) => void;
  onAnimatePass: (pass: SatellitePassDetail) => void;
  onPinPass: (pass: SatellitePassDetail) => void;
  isPinned: (id: string) => boolean;
}

/** Simplified stylized continental polygons (lon, lat) for crisp zero-dependency SVG map */
const WORLD_OUTLINES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // North America
  [[-168, 66], [-140, 70], [-95, 70], [-65, 58], [-55, 47], [-75, 35], [-81, 25], [-97, 26], [-105, 19], [-83, 9], [-78, 8], [-90, 15], [-115, 32], [-125, 49], [-152, 60], [-168, 66]],
  // South America
  [[-79, 9], [-62, 10], [-35, -6], [-40, -22], [-53, -34], [-68, -55], [-74, -46], [-71, -18], [-81, -5], [-79, 9]],
  // Europe
  [[-10, 36], [3, 43], [-5, 48], [2, 51], [10, 58], [28, 70], [50, 68], [45, 50], [30, 46], [24, 38], [12, 42], [-10, 36]],
  // Africa
  [[-17, 15], [-6, 36], [11, 37], [32, 31], [43, 12], [51, 11], [40, -10], [33, -26], [20, -35], [12, -16], [9, 4], [-8, 5], [-17, 15]],
  // Asia
  [[45, 50], [60, 70], [105, 75], [142, 72], [175, 65], [142, 46], [129, 35], [121, 24], [108, 16], [103, 2], [96, 16], [80, 8], [67, 24], [52, 26], [36, 36], [45, 50]],
  // Australia
  [[114, -22], [130, -12], [142, -11], [153, -26], [149, -38], [136, -35], [115, -34], [114, -22]],
  // Greenland
  [[-52, 60], [-42, 60], [-20, 72], [-30, 82], [-56, 80], [-58, 70], [-52, 60]],
];

function lonToSvgX(lon: number, width: number): number {
  return ((lon + 180) / 360) * width;
}

function latToSvgY(lat: number, height: number): number {
  return ((90 - lat) / 180) * height;
}

/**
 * Sample a true spherical-geometry visibility footprint circle on Earth's surface
 * and split segments cleanly at the ±180° antimeridian so high-latitude footprints
 * accurately widen in longitude without stretching across the map.
 */
function buildGeodesicFootprintSegments(
  centerLatDeg: number,
  centerLonDeg: number,
  radiusDeg: number,
  steps = 48,
): Array<Array<{ lat: number; lon: number }>> {
  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;
  const lat1 = centerLatDeg * DEG;
  const lon1 = centerLonDeg * DEG;
  const d = Math.min(89, Math.max(1, radiusDeg)) * DEG;
  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);

  const segments: Array<Array<{ lat: number; lon: number }>> = [];
  let current: Array<{ lat: number; lon: number }> = [];
  let prevLon: number | null = null;

  for (let i = 0; i <= steps; i++) {
    const brng = (i / steps) * Math.PI * 2;
    const lat2 = Math.asin(
      Math.max(-1, Math.min(1, sinLat1 * cosD + cosLat1 * sinD * Math.cos(brng))),
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brng) * sinD * cosLat1,
        cosD - sinLat1 * Math.sin(lat2),
      );
    let lonDeg = ((lon2 * RAD + 540) % 360) - 180;
    if (lonDeg === -180 && lon2 > 0) lonDeg = 180;
    const latDeg = lat2 * RAD;

    if (prevLon !== null && Math.abs(lonDeg - prevLon) > 180) {
      if (current.length > 1) segments.push(current);
      current = [];
    }
    current.push({ lat: latDeg, lon: lonDeg });
    prevLon = lonDeg;
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `T-${d}d ${h % 24}h ${String(m).padStart(2, '0')}m`;
  }
  return `T-${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function cloudBadge(
  cloudPct: number | null,
  lightTheme: boolean,
  nightVision: boolean,
): { text: string; tone: string } {
  if (cloudPct === null) return { text: 'Clouds n/a', tone: 'text-muted-foreground border-border' };
  const c = Math.round(cloudPct);
  if (nightVision) {
    if (c <= 25) return { text: `${c}% clouds · Clear`, tone: 'text-red-200 border-red-600/70' };
    if (c <= 60) return { text: `${c}% clouds · Partly`, tone: 'text-red-300 border-red-800/70' };
    return { text: `${c}% clouds · Obscured`, tone: 'text-red-400 border-red-900/70' };
  }
  if (c <= 25) {
    return {
      text: `${c}% clouds · Clear`,
      tone: lightTheme ? 'text-emerald-800 border-emerald-600/50 bg-emerald-500/10' : 'text-emerald-300 border-emerald-500/40',
    };
  }
  if (c <= 60) {
    return {
      text: `${c}% clouds · Partly`,
      tone: lightTheme ? 'text-amber-800 border-amber-600/50 bg-amber-500/10' : 'text-amber-300 border-amber-500/40',
    };
  }
  return {
    text: `${c}% clouds · Obscured`,
    tone: lightTheme ? 'text-red-800 border-red-600/50 bg-red-500/10' : 'text-red-300 border-red-500/40',
  };
}

export default function SatellitePassStudio({
  fleet,
  status,
  onRetry,
  lat,
  lon,
  locationLabel,
  timeZone = 'UTC',
  hourlyConditions,
  highlightedPassId,
  nightVision,
  onSelectPass,
  onAnimatePass,
  onPinPass,
  isPinned,
}: SatellitePassStudioProps): React.JSX.Element {
  const { theme } = useTheme();
  const lightTheme = isLightTheme(theme);
  const [selectedNorad, setSelectedNorad] = useState<number | 'all'>('all');
  const [trackedNorad, setTrackedNorad] = useState<number>(25544); // Default live ground track = ISS
  const [showAllPasses, setShowAllPasses] = useState<boolean>(false);
  const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());

  // Tick live telemetry & countdown every 2 seconds
  useEffect(() => {
    const timer = window.setInterval(() => setLiveNowMs(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, []);

  // Filter out ended passes so counts and cards always reflect active/upcoming opportunities
  const activePasses = useMemo(
    () => (fleet?.passes ?? []).filter((p) => p.setTimeMs >= liveNowMs),
    [fleet, liveNowMs],
  );

  const filteredPasses = useMemo(() => {
    if (selectedNorad === 'all') return activePasses;
    return activePasses.filter((p) => p.noradId === selectedNorad);
  }, [activePasses, selectedNorad]);

  const inProgressPass = useMemo(
    () => filteredPasses.find((p) => p.riseTimeMs <= liveNowMs && p.setTimeMs >= liveNowMs) ?? null,
    [filteredPasses, liveNowMs],
  );

  const nextFuturePass = useMemo(
    () => filteredPasses.find((p) => p.riseTimeMs > liveNowMs) ?? null,
    [filteredPasses, liveNowMs],
  );

  // Advance live spacecraft marker smoothly along server-propagated 1-orbit ground track.
  // Never substitute another spacecraft when the user explicitly selected a specific satellite.
  const { liveState, liveStateReason } = useMemo<{
    liveState: LiveSatelliteState | null;
    liveStateReason: 'ready' | 'missing' | 'expired';
  }>(() => {
    if (!fleet || !fleet.liveStates) return { liveState: null, liveStateReason: 'missing' };
    const base =
      selectedNorad === 'all'
        ? (fleet.liveStates[String(trackedNorad)] ?? Object.values(fleet.liveStates)[0] ?? null)
        : (fleet.liveStates[String(selectedNorad)] ?? null);
    if (!base) return { liveState: null, liveStateReason: 'missing' };
    const interpolated = interpolateLiveSatelliteState(base, liveNowMs);
    if (!interpolated) return { liveState: null, liveStateReason: 'expired' };
    return { liveState: interpolated, liveStateReason: 'ready' };
  }, [fleet, selectedNorad, trackedNorad, liveNowMs]);

  const footprintSegments = useMemo(() => {
    if (!liveState) return [];
    return buildGeodesicFootprintSegments(
      liveState.subLat,
      liveState.subLon,
      liveState.footprintRadiusDeg,
    );
  }, [liveState]);

  const visiblePassCards = showAllPasses ? filteredPasses : filteredPasses.slice(0, 12);

  const exportPassIcs = (pass: SatellitePassDetail) => {
    const ics = buildObservingIcs([
      {
        uid: `sat-pass-${pass.id}`,
        title: `${pass.name} Visible Pass (Max ${pass.maxElevation}°)`,
        startMs: pass.riseTimeMs,
        endMs: pass.setTimeMs,
        locationLabel,
        description: `Rise ${pass.riseDirection} (${Math.round(pass.riseAzimuth)}°), peak ${pass.maxElevation}° at ${formatTime(new Date(pass.maxTimeMs), timeZone)}, set ${pass.setDirection}. Sunlit ${formatPassDuration(pass.sunlitDurationSec)}${pass.bestMagnitude !== null ? `, mag ${pass.bestMagnitude.toFixed(1)}` : ''}.`,
      },
    ]);
    triggerTextDownload(`${pass.shortName.toLowerCase().replace(/\s+/g, '-')}-pass.ics`, ics);
  };

  const mapW = 520;
  const mapH = 220;

  return (
    <section
      aria-labelledby="satellite-studio-heading"
      className={cn(
        'container-primary p-4 sm:p-5 space-y-4 font-mono',
        nightVision && 'border-red-900/70 bg-red-950/20 text-red-200',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle pb-3">
        <div>
          <h2 id="satellite-studio-heading" className="text-sm font-bold uppercase tracking-wider flex items-center gap-2">
            <SatelliteIcon className="w-4 h-4 text-primary" aria-hidden="true" />
            Multi-Satellite Pass Studio &amp; Live Ground Track
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            True Earth-shadow sunlit pass predictions across 6 bright spacecraft · click any pass to draw &amp; animate on the Sky Dome.
          </p>
        </div>

        {inProgressPass ? (
          <div className="px-3 py-1.5 rounded border border-primary/60 bg-primary/15 text-xs">
            <span className="font-bold text-primary">In progress ({inProgressPass.shortName}): </span>
            <span className="tabular-nums">
              sets in {formatCountdown(inProgressPass.setTimeMs, liveNowMs).replace(/^T-/, '')}
            </span>
          </div>
        ) : nextFuturePass ? (
          <div className="px-3 py-1.5 rounded border border-subtle bg-muted/40 text-xs">
            <span className="text-muted-foreground">Next visible ({nextFuturePass.shortName}): </span>
            <span className="font-bold text-primary tabular-nums">
              {formatCountdown(nextFuturePass.riseTimeMs, liveNowMs)}
            </span>
          </div>
        ) : null}
      </div>

      {/* Fleet filter chips */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter satellite fleet">
        <button
          type="button"
          onClick={() => {
            setSelectedNorad('all');
            setShowAllPasses(false);
          }}
          className={cn(
            'px-2.5 py-1 rounded text-xs border transition-colors',
            selectedNorad === 'all'
              ? 'border-primary bg-primary/15 text-foreground font-bold'
              : 'border-border text-muted-foreground hover:text-foreground',
          )}
        >
          All Fleet ({activePasses.length})
        </button>
        {SATELLITE_CATALOG.map((sat) => {
          const count = activePasses.filter((p) => p.noradId === sat.noradId).length;
          const active = selectedNorad === sat.noradId;
          return (
            <button
              key={sat.noradId}
              type="button"
              onClick={() => {
                setSelectedNorad(sat.noradId);
                setTrackedNorad(sat.noradId);
                setShowAllPasses(false);
              }}
              className={cn(
                'px-2.5 py-1 rounded text-xs border transition-colors inline-flex items-center gap-1.5',
                active
                  ? 'border-primary bg-primary/15 text-foreground font-bold'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: nightVision ? '#ef4444' : sat.color }}
                aria-hidden="true"
              />
              {sat.shortName} ({count})
            </button>
          );
        })}
      </div>

      {status === 'loading' && (
        <p role="status" className="text-xs text-muted-foreground py-4 animate-pulse">
          Propagating orbital elements for ISS, Tiangong, Hubble, NOAA 19, Sentinel-2A, and Landsat 9…
        </p>
      )}

      {status === 'unavailable' && (
        <div role="status" className="rounded border border-border p-4 text-xs space-y-2">
          <p>Live satellite orbital elements could not be loaded from CelesTrak.</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 text-primary underline"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry satellite fleet
          </button>
        </div>
      )}

      {status === 'ready' && fleet && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Live Ground-Track Mini-Map + Live Telemetry */}
          <div className="xl:col-span-5 space-y-3">
            {liveState && (
              <>
                <div className="rounded border border-subtle bg-[#060b16] p-2 overflow-hidden">
                  <div className="flex items-center justify-between text-[11px] text-slate-300 px-1 pb-1.5">
                    <span className="font-bold">
                      LIVE TRACK: {liveState.name}
                    </span>
                    <span className={liveState.sunlit ? 'text-amber-300' : 'text-slate-400'}>
                      {liveState.sunlit ? '☀ Sunlit' : '● In Earth Shadow'}
                    </span>
                  </div>
                  <svg
                    viewBox={`0 0 ${mapW} ${mapH}`}
                    className="w-full h-auto block"
                    role="img"
                    aria-label={`Live ground track map for ${liveState.name}, currently at latitude ${liveState.subLat}, longitude ${liveState.subLon}`}
                  >
                    {/* Ocean */}
                    <rect x={0} y={0} width={mapW} height={mapH} fill={nightVision ? '#120303' : '#081226'} />
                    {/* Lat/Lon Graticule */}
                    {[-60, -30, 0, 30, 60].map((gLat) => (
                      <line
                        key={`lat-${gLat}`}
                        x1={0}
                        y1={latToSvgY(gLat, mapH)}
                        x2={mapW}
                        y2={latToSvgY(gLat, mapH)}
                        stroke={nightVision ? 'rgba(220,38,38,0.16)' : 'rgba(148,163,184,0.14)'}
                        strokeDasharray={gLat === 0 ? undefined : '2 4'}
                      />
                    ))}
                    {[-120, -60, 0, 60, 120].map((gLon) => (
                      <line
                        key={`lon-${gLon}`}
                        x1={lonToSvgX(gLon, mapW)}
                        y1={0}
                        x2={lonToSvgX(gLon, mapW)}
                        y2={mapH}
                        stroke={nightVision ? 'rgba(220,38,38,0.16)' : 'rgba(148,163,184,0.14)'}
                        strokeDasharray="2 4"
                      />
                    ))}

                    {/* Stylized Continental Outlines */}
                    {WORLD_OUTLINES.map((poly, idx) => (
                      <polygon
                        key={idx}
                        points={poly.map(([plon, plat]) => `${lonToSvgX(plon, mapW)},${latToSvgY(plat, mapH)}`).join(' ')}
                        fill={nightVision ? '#2b0808' : '#162542'}
                        stroke={nightVision ? '#7f1d1d' : '#334155'}
                        strokeWidth={0.8}
                      />
                    ))}

                    {/* 1-Orbit Ground Track Segments */}
                    {liveState.groundTrackSegments.map((seg, segIdx) => (
                      <polyline
                        key={segIdx}
                        fill="none"
                        stroke={nightVision ? '#ef4444' : liveState.color}
                        strokeWidth={1.6}
                        strokeOpacity={0.85}
                        points={seg.map((pt) => `${lonToSvgX(pt.lon, mapW)},${latToSvgY(pt.lat, mapH)}`).join(' ')}
                      />
                    ))}

                    {/* True Geodesic Spherical Visibility Footprint (split at ±180°) */}
                    {footprintSegments.map((seg, idx) => (
                      <polyline
                        key={`fp-${idx}`}
                        fill="none"
                        stroke={nightVision ? '#f87171' : liveState.color}
                        strokeWidth={1.1}
                        strokeDasharray="3 3"
                        points={seg.map((pt) => `${lonToSvgX(pt.lon, mapW)},${latToSvgY(pt.lat, mapH)}`).join(' ')}
                      />
                    ))}

                    {/* Observer Pin */}
                    <circle
                      cx={lonToSvgX(lon, mapW)}
                      cy={latToSvgY(lat, mapH)}
                      r={3.5}
                      fill={nightVision ? '#fca5a5' : '#fde047'}
                      stroke="#000"
                      strokeWidth={1}
                    />

                    {/* Live Spacecraft Position */}
                    <circle
                      cx={lonToSvgX(liveState.subLon, mapW)}
                      cy={latToSvgY(liveState.subLat, mapH)}
                      r={4.5}
                      fill={nightVision ? '#fecaca' : '#ffffff'}
                      stroke={nightVision ? '#dc2626' : liveState.color}
                      strokeWidth={2}
                    />
                  </svg>
                </div>

                {/* Live Telemetry Readouts */}
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded bg-muted/50 p-2">
                    <dt className="text-[10px] uppercase text-muted-foreground">Sub-Sat</dt>
                    <dd className="font-bold tabular-nums">
                      {Math.abs(liveState.subLat).toFixed(1)}°{liveState.subLat >= 0 ? 'N' : 'S'}, {Math.abs(liveState.subLon).toFixed(1)}°{liveState.subLon >= 0 ? 'E' : 'W'}
                    </dd>
                  </div>
                  <div className="rounded bg-muted/50 p-2">
                    <dt className="text-[10px] uppercase text-muted-foreground">Orbit Alt</dt>
                    <dd className="font-bold tabular-nums">{liveState.altitudeKm} km</dd>
                  </div>
                  <div className="rounded bg-muted/50 p-2">
                    <dt className="text-[10px] uppercase text-muted-foreground">Velocity</dt>
                    <dd className="font-bold tabular-nums">{liveState.velocityKmS.toFixed(2)} km/s</dd>
                  </div>
                  <div className="rounded bg-muted/50 p-2">
                    <dt className="text-[10px] uppercase text-muted-foreground">Range (snap)</dt>
                    <dd className="font-bold tabular-nums">{liveState.rangeKm.toLocaleString()} km</dd>
                  </div>
                </dl>
              </>
            )}

            {!liveState && (
              <div role="status" className="rounded border border-subtle p-3 text-xs space-y-2">
                <p className="text-muted-foreground">
                  {liveStateReason === 'expired'
                    ? 'The precomputed 1-orbit ground track has expired.'
                    : selectedNorad !== 'all'
                      ? `Live telemetry is unavailable for ${SATELLITE_CATALOG.find((s) => s.noradId === selectedNorad)?.name ?? 'this satellite'}.`
                      : 'Live ground-track telemetry is currently unavailable.'}
                </p>
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 text-primary underline"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Refresh live track
                </button>
              </div>
            )}

            <p className="text-[11px] text-muted-foreground">
              Fleet coverage: {fleet.availability.loadedCount}/{fleet.availability.totalCount} active TLEs. Yellow pin marks your observing location.
            </p>
          </div>

          {/* Upcoming Visible Pass Cards */}
          <div className="xl:col-span-7 space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
            {filteredPasses.length === 0 ? (
              <p className="text-xs text-muted-foreground p-4 border border-subtle rounded">
                No sunlit dark-sky passes above 10° elevation calculated in the next 48 hours for this filter.
              </p>
            ) : (
              <>
              {visiblePassCards.map((pass) => {
                const active = highlightedPassId === pass.id;
                const cc = cloudCoverAtTime(hourlyConditions, pass.maxTimeMs);
                const cb = cloudBadge(cc, lightTheme, nightVision);
                const pinned = isPinned(pass.id);

                return (
                  <article
                    key={pass.id}
                    className={cn(
                      'rounded border p-3 transition-colors space-y-2',
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-subtle bg-card/40 hover:border-primary/50',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTrackedNorad(pass.noradId);
                          onSelectPass(pass);
                        }}
                        className="text-left flex items-center gap-2 group"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: nightVision ? '#ef4444' : pass.color }}
                          aria-hidden="true"
                        />
                        <span className="font-bold text-sm group-hover:underline">
                          {pass.name}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(new Date(pass.riseTimeMs), timeZone)}
                        </span>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded border border-subtle font-bold text-primary">
                          Max {pass.maxElevation}°
                        </span>
                        {pass.bestMagnitude !== null && (
                          <span className="px-2 py-0.5 rounded border border-subtle">
                            mag {pass.bestMagnitude > 0 ? '+' : ''}{pass.bestMagnitude.toFixed(1)}
                          </span>
                        )}
                        <span className={cn('px-2 py-0.5 rounded border', cb.tone)}>
                          {cb.text}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-muted-foreground block text-[10px]">RISE</span>
                        <span className="font-semibold">
                          {formatTime(new Date(pass.riseTimeMs), timeZone)} ({pass.riseDirection})
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px]">PEAK</span>
                        <span className="font-semibold">
                          {formatTime(new Date(pass.maxTimeMs), timeZone)} ({pass.maxElevation}°)
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px]">SET</span>
                        <span className="font-semibold">
                          {formatTime(new Date(pass.setTimeMs), timeZone)} ({pass.setDirection})
                        </span>
                      </div>
                    </div>

                    {pass.eclipseEntryMs !== null && (
                      <p className={cn('text-[11px]', nightVision ? 'text-red-300' : lightTheme ? 'text-amber-800' : 'text-amber-300')}>
                        Enters Earth&apos;s shadow at {formatTime(new Date(pass.eclipseEntryMs), timeZone)} ({Math.round(pass.eclipseEntryAltitude ?? 0)}° elev) — fades mid-sky.
                      </p>
                    )}
                    {pass.eclipseExitMs !== null && pass.eclipseEntryMs === null && (
                      <p className={cn('text-[11px]', nightVision ? 'text-red-200' : lightTheme ? 'text-emerald-800' : 'text-emerald-300')}>
                        Emerges from Earth&apos;s shadow at {formatTime(new Date(pass.eclipseExitMs), timeZone)} ({Math.round(pass.eclipseExitAltitude ?? 0)}° elev).
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTrackedNorad(pass.noradId);
                          onAnimatePass(pass);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-primary/50 bg-primary/10 hover:bg-primary/20 text-foreground font-semibold transition-colors"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        Animate on Dome
                      </button>
                      <button
                        type="button"
                        onClick={() => onPinPass(pass)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-border hover:bg-muted/60 transition-colors"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        {pinned ? 'Pinned in Plan' : 'Add to Plan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => exportPassIcs(pass)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-border hover:bg-muted/60 transition-colors"
                      >
                        <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                        .ics Reminder
                      </button>
                    </div>
                  </article>
                );
              })}
              {filteredPasses.length > 12 && (
                <button
                  type="button"
                  onClick={() => setShowAllPasses((v) => !v)}
                  className="w-full py-2 rounded border border-border text-xs text-primary font-semibold hover:bg-muted/50 transition-colors"
                >
                  {showAllPasses
                    ? 'Show fewer passes'
                    : `Show all ${filteredPasses.length} upcoming passes`}
                </button>
              )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
