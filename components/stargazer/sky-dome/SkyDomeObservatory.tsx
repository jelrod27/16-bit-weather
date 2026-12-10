'use client';

/**
 * Stargazer Sky Dome & Observatory Workspace
 *
 * End-to-end interactive astronomy command center integrating:
 * 1. High-DPI Interactive Sky Dome Planetarium (stars, constellations, Milky Way, planets, Moon, 151 DSOs, meteor radiants)
 * 2. Multi-Satellite Pass Studio & Live 2D Earth Ground-Track (ISS, Tiangong, Hubble, NOAA 19, Sentinel-2A, Landsat 9)
 * 3. Unified Tonight's Best Windows & Aurora Watch Planner (NOAA SWPC Kp + 3h Forecast + Solar Wind Bz + Open-Meteo Clouds)
 * 4. Altitude-vs-Time Transit Curve Chart & Persistent Observing Plan (.ics + text export)
 * 5. Authentic 650nm Red Night-Vision Mode scoped via CSS custom properties across all light/dark themes
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CalendarPlus,
  Compass,
  Eye,
  Pause,
  Play,
  Plus,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  angularSeparationDeg,
  computeSkySnapshot,
  formatDec,
  formatRa,
  type SkyDomeSnapshot,
  type SkyInspectableTarget,
  type SkyProjection,
} from '@/lib/stargazer/sky-dome';
import { catalogObjectAltAz } from '@/lib/stargazer/astronomy';
import {
  buildMissionWindows,
  cloudCoverAtTime,
  evaluateHourlyAurora,
  type AuroraWindowApiPayload,
  type MissionWindow,
} from '@/lib/stargazer/aurora-planner';
import {
  describePassIllumination,
  type SatelliteFleetResponse,
  type SatellitePassDetail,
} from '@/lib/stargazer/satellite-types';
import {
  formatObservingTime,
  getStargazerHref,
  type StargazerContext,
  type StargazerEquipment,
} from '@/lib/stargazer/context';
import { describeSkyPosition } from '@/lib/stargazer/direction';
import { formatTime } from '@/lib/stargazer/format';
import {
  buildObservingIcs,
  MAX_SESSION_ITEMS,
  parseStoredSessionItems,
  triggerTextDownload,
  type ObservingSessionItem,
} from '@/lib/stargazer/session-export';
import { formatCoordinateParam } from '@/lib/utils/coordinates';
import { useTheme } from '@/components/theme-provider';
import { isLightTheme } from '@/lib/theme-config';
import type { StargazerForecast } from '@/lib/stargazer/types';
import SkyDomeCanvas, {
  type SkyDomeLayerVisibility,
} from '@/components/stargazer/sky-dome/SkyDomeCanvas';
import SatellitePassStudio from '@/components/stargazer/sky-dome/SatellitePassStudio';
import NightTransitChart from '@/components/stargazer/sky-dome/NightTransitChart';
import ObservingSessionList from '@/components/stargazer/sky-dome/ObservingSessionList';
import { cn } from '@/lib/utils';

export interface SkyDomeObservatoryProps {
  data: StargazerForecast;
  context: StargazerContext;
  /** Periodic current clock timestamp (ms) passed from StargazerCommandCenter */
  nowMs?: number;
}

type PlaybackMode =
  | { kind: 'idle' }
  | { kind: 'timelapse'; minutesPerSecond: number }
  | { kind: 'pass'; passId: string; endMs: number; secondsPerSecond: number };

const DEFAULT_LAYERS: SkyDomeLayerVisibility = {
  stars: true,
  constellations: true,
  constellationLabels: true,
  planets: true,
  deepSky: true,
  milkyWay: true,
  satellites: true,
  grid: true,
  clouds: true,
  auroraGlow: true,
};

const LAYER_CONTROLS: ReadonlyArray<{ key: keyof SkyDomeLayerVisibility; label: string }> = [
  { key: 'stars', label: 'Stars' },
  { key: 'constellations', label: 'Constellations' },
  { key: 'constellationLabels', label: 'Labels' },
  { key: 'planets', label: 'Planets & Moon' },
  { key: 'deepSky', label: 'Deep Sky' },
  { key: 'milkyWay', label: 'Milky Way' },
  { key: 'satellites', label: 'Satellites' },
  { key: 'grid', label: 'Grid & Ecliptic' },
  { key: 'clouds', label: 'Cloud Veil' },
  { key: 'auroraGlow', label: 'Aurora Glow' },
];

const COMPASS_PRESETS: ReadonlyArray<{ label: string; heading: number }> = [
  { label: 'N', heading: 0 },
  { label: 'E', heading: 90 },
  { label: 'S', heading: 180 },
  { label: 'W', heading: 270 },
];

/**
 * 650nm deep-red CSS variable overrides applied when Night Vision Mode is ON so
 * descendants remain high-contrast and dark-adaptation-safe regardless of base theme.
 * Tailwind color tokens (`--background`, `--primary`, `--border`, etc.) MUST be bare
 * space-separated HSL triplets matching `app/theme.css` (`hsl(var(--token))`).
 */
const NIGHT_VISION_STYLE: React.CSSProperties = {
  '--background': '0 82% 3%',
  '--foreground': '0 93% 82%',
  '--card': '0 78% 5%',
  '--card-foreground': '0 93% 82%',
  '--popover': '0 78% 5%',
  '--popover-foreground': '0 93% 82%',
  '--muted': '0 68% 9%',
  '--muted-foreground': '0 64% 68%',
  '--primary': '0 88% 68%',
  '--primary-foreground': '0 82% 4%',
  '--secondary': '0 68% 10%',
  '--secondary-foreground': '0 93% 82%',
  '--accent': '0 76% 42%',
  '--accent-foreground': '0 93% 86%',
  '--border': '0 63% 31%',
  '--input': '0 78% 6%',
  '--ring': '0 88% 68%',
  '--bg': 'hsl(0 82% 3%)',
  '--bg-elev': 'hsl(0 78% 5%)',
  '--text': 'hsl(0 93% 82%)',
  '--text-muted': 'hsl(0 64% 68%)',
  '--border-subtle': 'rgba(220, 38, 38, 0.35)',
  '--theme-bg-rgb': '16, 2, 2',
  '--theme-accent-rgb': '248, 113, 113',
} as React.CSSProperties;

function statusTone(
  status: MissionWindow['status'],
  nightVision: boolean,
  lightTheme: boolean,
): string {
  if (nightVision) {
    return status === 'recommended'
      ? 'border-red-500/80 text-red-200'
      : 'border-red-900/70 text-red-300/85';
  }
  if (status === 'recommended') {
    return lightTheme
      ? 'border-emerald-600/50 bg-emerald-500/5 text-emerald-800'
      : 'border-emerald-500/50 text-emerald-300';
  }
  if (status === 'marginal') {
    return lightTheme
      ? 'border-amber-600/50 bg-amber-500/5 text-amber-800'
      : 'border-amber-500/50 text-amber-300';
  }
  return 'border-border text-muted-foreground';
}

/**
 * Resolve live coordinates for the currently inspected target from the latest Sky Dome snapshot
 * so scrubbing or running Time-Lapse keeps the Inspector live rather than frozen at click time.
 */
function resolveLiveInspectedTarget(
  base: SkyInspectableTarget | null,
  snapshot: SkyDomeSnapshot,
  passes: ReadonlyArray<SatellitePassDetail>,
): (SkyInspectableTarget & { belowHorizonNow?: boolean }) | null {
  if (!base) return null;

  if (base.kind === 'moon') {
    return {
      ...base,
      subtitle: `${snapshot.moon.phaseName} · ${Math.round(snapshot.moon.illuminationPct)}% illuminated`,
      altitude: Math.round(snapshot.moon.altitude * 10) / 10,
      azimuth: Math.round(snapshot.moon.azimuth * 10) / 10,
      ra: snapshot.moon.ra,
      dec: snapshot.moon.dec,
      belowHorizonNow: snapshot.moon.altitude < 0,
    };
  }

  if (base.kind === 'planet') {
    const match = snapshot.planets.find((p) => p.id === base.id);
    if (!match) return { ...base, altitude: -1, belowHorizonNow: true };
    return {
      ...base,
      subtitle: `Planet · mag ${match.magnitude > 0 ? '+' : ''}${match.magnitude.toFixed(1)} · ${match.elongationDeg}° from Sun`,
      altitude: Math.round(match.altitude * 10) / 10,
      azimuth: Math.round(match.azimuth * 10) / 10,
      ra: match.ra,
      dec: match.dec,
      magnitude: match.magnitude,
      moonSeparationDeg: match.moonSeparationDeg,
      belowHorizonNow: match.altitude < 0,
    };
  }

  if (base.kind === 'star') {
    const match = snapshot.stars.find((s) => s.id === base.id);
    if (!match) return { ...base, altitude: -1, belowHorizonNow: true };
    return {
      ...base,
      altitude: Math.round(match.altitude * 10) / 10,
      azimuth: Math.round(match.azimuth * 10) / 10,
      belowHorizonNow: match.altitude < 0,
    };
  }

  if (base.kind === 'dso') {
    const match = snapshot.deepSkyObjects.find((d) => d.id === base.id);
    if (match) {
      return {
        ...base,
        altitude: Math.round(match.altitude * 10) / 10,
        azimuth: Math.round(match.azimuth * 10) / 10,
        moonSeparationDeg: match.moonSeparationDeg,
        belowHorizonNow: match.altitude < 0,
      };
    }
    // DSO may be omitted by equipmentFilter or maxDsoCount — compute true live horizon coordinates
    if (base.ra !== undefined && base.dec !== undefined) {
      const hor = catalogObjectAltAz(
        base.ra,
        base.dec,
        snapshot.lat,
        snapshot.lon,
        new Date(snapshot.timestamp),
      );
      return {
        ...base,
        altitude: Math.round(hor.altitude * 10) / 10,
        azimuth: Math.round(hor.azimuth * 10) / 10,
        moonSeparationDeg:
          Math.round(
            angularSeparationDeg(hor.altitude, hor.azimuth, snapshot.moon.altitude, snapshot.moon.azimuth) * 10,
          ) / 10,
        belowHorizonNow: hor.altitude < 0,
      };
    }
    return { ...base, altitude: -1, belowHorizonNow: true };
  }

  if (base.kind === 'radiant') {
    const match = snapshot.meteorRadiants.find((r) => r.id === base.id);
    if (!match) return { ...base, altitude: -1, belowHorizonNow: true };
    return {
      ...base,
      altitude: Math.round(match.altitude * 10) / 10,
      azimuth: Math.round(match.azimuth * 10) / 10,
      belowHorizonNow: match.altitude < 0,
    };
  }

  if (base.kind === 'satellite') {
    const pass = passes.find((p) => p.id === base.id);
    if (pass && pass.trajectory.length > 0) {
      const t = snapshot.timestamp;
      if (t >= pass.riseTimeMs && t <= pass.setTimeMs) {
        let closest = pass.trajectory[0]!;
        let minDiff = Math.abs(closest.timeMs - t);
        for (const pt of pass.trajectory) {
          const d = Math.abs(pt.timeMs - t);
          if (d < minDiff) {
            minDiff = d;
            closest = pt;
          }
        }
        return {
          ...base,
          altitude: closest.altitude,
          azimuth: closest.azimuth,
          magnitude: closest.magnitude ?? base.magnitude,
          belowHorizonNow: false,
        };
      }
      // Outside the pass interval: never display stale peak above-horizon coordinates
      return {
        ...base,
        altitude: -1,
        belowHorizonNow: true,
      };
    }
  }

  return base;
}

export default function SkyDomeObservatory({
  data,
  context,
  nowMs: nowMsProp,
}: SkyDomeObservatoryProps): React.JSX.Element {
  const { theme } = useTheme();
  const lightTheme = isLightTheme(theme);
  const effectiveNowMs = nowMsProp ?? Date.parse(data.generatedAt);

  const { lat, lon, timezone, bortle } = data.location;
  const locationLabel =
    context.label ||
    data.location.displayName ||
    data.location.name ||
    `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  const storageKey = `16bw:observing-plan:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const isNormalNight = data.darkWindow.status !== 'none' && data.darkWindow.status !== 'continuous';

  // Compute observing night timeline bounds (sunset -> sunrise, or 24h fallback)
  const timelineBounds = useMemo(() => {
    const genMs = Date.parse(data.generatedAt) || effectiveNowMs;
    const duskMs = new Date(data.darkWindow.astronomicalDusk).getTime();
    const dawnMs = new Date(data.darkWindow.astronomicalDawn).getTime();
    const sunsetMs = data.darkWindow.sunset ? new Date(data.darkWindow.sunset).getTime() : duskMs;
    const sunriseMs = data.darkWindow.sunrise ? new Date(data.darkWindow.sunrise).getTime() : dawnMs;

    if (
      data.darkWindow.status === 'none' ||
      !Number.isFinite(sunsetMs) ||
      !Number.isFinite(sunriseMs) ||
      sunriseMs <= sunsetMs
    ) {
      return {
        startMs: genMs,
        endMs: genMs + 24 * 3600_000,
        duskMs: genMs,
        dawnMs: genMs + 12 * 3600_000,
      };
    }
    return {
      startMs: sunsetMs - 30 * 60_000,
      endMs: sunriseMs + 30 * 60_000,
      duskMs,
      dawnMs,
    };
  }, [data.darkWindow, data.generatedAt, effectiveNowMs]);

  const initialTimeMs = useMemo(() => {
    if (context.at && context.at >= timelineBounds.startMs && context.at <= timelineBounds.endMs) {
      return context.at;
    }
    if (data.bestWindow) {
      const s = new Date(data.bestWindow.startTime).getTime();
      const e = new Date(data.bestWindow.endTime).getTime();
      if (Number.isFinite(s) && Number.isFinite(e)) return Math.round((s + e) / 2);
    }
    if (effectiveNowMs >= timelineBounds.startMs && effectiveNowMs <= timelineBounds.endMs) {
      return effectiveNowMs;
    }
    return timelineBounds.duskMs;
  }, [context.at, data.bestWindow, timelineBounds, effectiveNowMs]);

  // Interactive Observatory State
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(initialTimeMs);
  const currentTimeRef = useRef<number>(currentTimeMs);
  currentTimeRef.current = currentTimeMs;

  const [headingDeg, setHeadingDeg] = useState<number>(lat >= 0 ? 180 : 0);
  const [projection, setProjection] = useState<SkyProjection>('stereographic');
  const [zoom, setZoom] = useState<number>(1);
  const [equipmentFilter, setEquipmentFilter] = useState<StargazerEquipment | 'all'>(context.equipment);
  const [layers, setLayers] = useState<SkyDomeLayerVisibility>(DEFAULT_LAYERS);
  const [nightVision, setNightVision] = useState<boolean>(false);
  const [playback, setPlayback] = useState<PlaybackMode>({ kind: 'idle' });
  const [selectedTargetBase, setSelectedTargetBase] = useState<SkyInspectableTarget | null>(null);
  const [highlightedPassId, setHighlightedPassId] = useState<string | null>(null);
  const [showAccessibleTable, setShowAccessibleTable] = useState<boolean>(false);
  const [directoryCategory, setDirectoryCategory] = useState<
    'all' | 'solar' | 'dso' | 'star' | 'radiant' | 'satellite'
  >('all');
  const [directoryQuery, setDirectoryQuery] = useState<string>('');

  // Lazy-loaded Satellite Fleet & Aurora Window API state
  const [fleet, setFleet] = useState<SatelliteFleetResponse | null>(null);
  const [fleetStatus, setFleetStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [fleetReloadKey, setFleetReloadKey] = useState(0);

  const [aurora, setAurora] = useState<AuroraWindowApiPayload | null>(null);
  const [auroraStatus, setAuroraStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [auroraReloadKey, setAuroraReloadKey] = useState(0);

  // Persistent Observing Session Plan (strictly validated on read/write)
  const [sessionItems, setSessionItems] = useState<ObservingSessionItem[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        setSessionItems(parseStoredSessionItems(JSON.parse(raw)));
      } else {
        setSessionItems([]);
      }
    } catch {
      setSessionItems([]);
    }
  }, [storageKey]);

  const persistSession = useCallback(
    (updater: (prev: ObservingSessionItem[]) => ObservingSessionItem[]) => {
      setSessionItems((prev) => {
        const next = parseStoredSessionItems(updater(prev)).slice(0, MAX_SESSION_ITEMS);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [storageKey],
  );

  // Fetch multi-satellite fleet lazily (coordinates rounded to 0.1° for GPS privacy & CDN cache hit rate)
  useEffect(() => {
    const controller = new AbortController();
    setFleetStatus('loading');
    const params = new URLSearchParams({
      lat: formatCoordinateParam(lat, 1),
      lon: formatCoordinateParam(lon, 1),
      days: '2',
    });
    fetch(`/api/stargazer/satellites?${params}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('unavailable'))))
      .then((payload: SatelliteFleetResponse) => {
        if (controller.signal.aborted) return;
        setFleet(payload);
        setFleetStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setFleetStatus('unavailable');
      });
    return () => controller.abort();
  }, [lat, lon, fleetReloadKey]);

  // Fetch unified aurora & solar-wind window lazily and refresh every 5 minutes while visible
  useEffect(() => {
    const controller = new AbortController();
    setAuroraStatus('loading');
    const params = new URLSearchParams({
      lat: formatCoordinateParam(lat, 1),
      lon: formatCoordinateParam(lon, 1),
    });
    fetch(`/api/stargazer/aurora-window?${params}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('unavailable'))))
      .then((payload: AuroraWindowApiPayload) => {
        if (controller.signal.aborted) return;
        setAurora(payload);
        setAuroraStatus(payload.availability === 'unavailable' ? 'unavailable' : 'ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setAuroraStatus('unavailable');
      });
    return () => controller.abort();
  }, [lat, lon, auroraReloadKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setAuroraReloadKey((k) => k + 1);
      }
    }, 5 * 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Pure React 19 animation loop (no setState inside another setState updater)
  useEffect(() => {
    if (playback.kind === 'idle') return;
    let frameId = 0;
    let active = true;
    let lastFrameMs = performance.now();

    const tick = (nowPerf: number) => {
      if (!active) return;
      const dtSec = Math.min(0.1, Math.max(0, (nowPerf - lastFrameMs) / 1000));
      lastFrameMs = nowPerf;

      const prev = currentTimeRef.current;
      const limitEnd = playback.kind === 'timelapse' ? timelineBounds.endMs : playback.endMs;
      const deltaMs =
        playback.kind === 'timelapse'
          ? dtSec * playback.minutesPerSecond * 60_000
          : dtSec * playback.secondsPerSecond * 1000;
      const next = Math.round(prev + deltaMs);

      if (next >= limitEnd) {
        currentTimeRef.current = limitEnd;
        setCurrentTimeMs(limitEnd);
        setPlayback({ kind: 'idle' });
        return;
      }

      currentTimeRef.current = next;
      setCurrentTimeMs(next);
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      window.cancelAnimationFrame(frameId);
    };
  }, [playback, timelineBounds.endMs]);

  // Compute real-time Sky Dome snapshot
  const snapshot = useMemo(
    () =>
      computeSkySnapshot(lat, lon, new Date(currentTimeMs), {
        headingDeg,
        projection,
        equipment: equipmentFilter,
        maxDsoCount: 40,
      }),
    [lat, lon, currentTimeMs, headingDeg, projection, equipmentFilter],
  );

  // Keep inspected target coordinates live as the user scrubs or plays time-lapse
  const selectedTarget = useMemo(
    () => resolveLiveInspectedTarget(selectedTargetBase, snapshot, fleet?.passes ?? []),
    [selectedTargetBase, snapshot, fleet?.passes],
  );

  const currentCloudPct = useMemo(
    () => cloudCoverAtTime(data.hourlyConditions, currentTimeMs),
    [data.hourlyConditions, currentTimeMs],
  );

  const currentAuroraAssessment = useMemo(
    () =>
      evaluateHourlyAurora({
        timeMs: currentTimeMs,
        lat,
        lon,
        cloudCoverPct: currentCloudPct,
        isDark: snapshot.sun.altitude <= -6,
        aurora,
        moonIlluminationPct: snapshot.moon.illuminationPct,
        nowMs: effectiveNowMs,
      }),
    [
      currentTimeMs,
      lat,
      lon,
      currentCloudPct,
      snapshot.sun.altitude,
      snapshot.moon.illuminationPct,
      aurora,
      effectiveNowMs,
    ],
  );

  const missionWindows = useMemo(
    () =>
      buildMissionWindows({
        forecast: data,
        aurora,
        satellitePasses: fleet?.passes ?? [],
        nowMs: effectiveNowMs,
      }),
    [data, aurora, fleet, effectiveNowMs],
  );

  const toggleLayer = (key: keyof SkyDomeLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleTimelapse = () => {
    if (playback.kind !== 'idle') {
      setPlayback({ kind: 'idle' });
      return;
    }
    if (currentTimeRef.current >= timelineBounds.endMs || currentTimeRef.current < timelineBounds.startMs) {
      currentTimeRef.current = timelineBounds.startMs;
      setCurrentTimeMs(timelineBounds.startMs);
    }
    setPlayback({ kind: 'timelapse', minutesPerSecond: 30 });
  };

  const handleAnimatePass = useCallback((pass: SatellitePassDetail) => {
    setHighlightedPassId(pass.id);
    setLayers((prev) => ({ ...prev, satellites: true }));
    setSelectedTargetBase({
      kind: 'satellite',
      id: pass.id,
      name: pass.name,
      subtitle: `${pass.riseDirection} → ${pass.setDirection} · Max ${pass.maxElevation}°${pass.bestMagnitude !== null ? ` · mag ${pass.bestMagnitude.toFixed(1)}` : ''}`,
      altitude: pass.maxElevation,
      azimuth: pass.maxAzimuth,
      magnitude: pass.bestMagnitude ?? undefined,
      satelliteNoradId: pass.noradId,
      description: describePassIllumination(pass),
    });
    currentTimeRef.current = pass.riseTimeMs;
    setCurrentTimeMs(pass.riseTimeMs);
    setPlayback({
      kind: 'pass',
      passId: pass.id,
      endMs: pass.setTimeMs,
      secondsPerSecond: Math.max(8, Math.round(pass.durationSec / 14)),
    });
  }, []);

  const handleSelectPass = useCallback((pass: SatellitePassDetail) => {
    setPlayback({ kind: 'idle' });
    setHighlightedPassId(pass.id);
    currentTimeRef.current = pass.maxTimeMs;
    setCurrentTimeMs(pass.maxTimeMs);
    setSelectedTargetBase({
      kind: 'satellite',
      id: pass.id,
      name: pass.name,
      subtitle: `${pass.riseDirection} → ${pass.setDirection} · Max ${pass.maxElevation}°${pass.bestMagnitude !== null ? ` · mag ${pass.bestMagnitude.toFixed(1)}` : ''}`,
      altitude: pass.maxElevation,
      azimuth: pass.maxAzimuth,
      magnitude: pass.bestMagnitude ?? undefined,
      satelliteNoradId: pass.noradId,
      description: describePassIllumination(pass),
    });
  }, []);

  const isPinned = useCallback(
    (id: string) => sessionItems.some((item) => item.id === id),
    [sessionItems],
  );

  const handlePinTarget = useCallback(
    (target: SkyInspectableTarget) => {
      // If pinning a satellite from the Inspector, use its true rise/set pass interval matching Studio
      const matchedPass =
        target.kind === 'satellite'
          ? (fleet?.passes ?? []).find((p) => p.id === target.id)
          : undefined;
      persistSession((prev) => {
        if (prev.some((item) => item.id === target.id)) return prev;
        return [
          ...prev,
          matchedPass
            ? {
                id: matchedPass.id,
                kind: 'satellite',
                name: `${matchedPass.name} Pass (${matchedPass.maxElevation}° peak)`,
                subtitle: `${matchedPass.riseDirection} → ${matchedPass.setDirection}${matchedPass.bestMagnitude !== null ? ` · mag ${matchedPass.bestMagnitude.toFixed(1)}` : ''}`,
                scheduledMs: matchedPass.riseTimeMs,
                endMs: matchedPass.setTimeMs,
                completed: false,
              }
            : {
                id: target.id,
                kind: target.kind,
                name: target.name,
                subtitle: target.subtitle,
                scheduledMs: currentTimeMs,
                notes: describeSkyPosition({ altitude: target.altitude, azimuth: target.azimuth }),
                completed: false,
              },
        ];
      });
    },
    [currentTimeMs, fleet?.passes, persistSession],
  );

  const handlePinPass = useCallback(
    (pass: SatellitePassDetail) => {
      persistSession((prev) => {
        if (prev.some((item) => item.id === pass.id)) return prev;
        return [
          ...prev,
          {
            id: pass.id,
            kind: 'satellite',
            name: `${pass.name} Pass (${pass.maxElevation}° peak)`,
            subtitle: `${pass.riseDirection} → ${pass.setDirection}${pass.bestMagnitude !== null ? ` · mag ${pass.bestMagnitude.toFixed(1)}` : ''}`,
            scheduledMs: pass.riseTimeMs,
            endMs: pass.setTimeMs,
            completed: false,
          },
        ];
      });
    },
    [persistSession],
  );

  const exportTargetIcs = (target: SkyInspectableTarget) => {
    const ics = buildObservingIcs([
      {
        uid: `target-${target.id}-${currentTimeMs}`,
        title: `Observe ${target.name}`,
        startMs: currentTimeMs,
        endMs: currentTimeMs + 30 * 60_000,
        locationLabel,
        description: `${target.subtitle}. ${describeSkyPosition({ altitude: target.altitude, azimuth: target.azimuth })}.`,
      },
    ]);
    triggerTextDownload(`${target.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-observing.ics`, ics);
  };

  const handleJumpWindow = (win: MissionWindow) => {
    if (win.jumpToMs === null) return;
    setPlayback({ kind: 'idle' });
    currentTimeRef.current = win.jumpToMs;
    setCurrentTimeMs(win.jumpToMs);
    if (win.passId && fleet) {
      const match = fleet.passes.find((p) => p.id === win.passId);
      if (match) handleSelectPass(match);
    }
  };

  const visiblePlanets = useMemo(
    () => snapshot.planets.filter((p) => p.altitude >= 0),
    [snapshot.planets],
  );

  // Full keyboard-accessible directory of EVERY inspectable object currently above the horizon
  const accessibleDirectoryRows = useMemo<
    Array<{
      category: 'solar' | 'dso' | 'star' | 'radiant' | 'satellite';
      kindLabel: string;
      target: SkyInspectableTarget;
    }>
  >(() => {
    const rows: Array<{
      category: 'solar' | 'dso' | 'star' | 'radiant' | 'satellite';
      kindLabel: string;
      target: SkyInspectableTarget;
    }> = [];

    if (snapshot.moon.altitude >= 0) {
      rows.push({
        category: 'solar',
        kindLabel: snapshot.moon.phaseName,
        target: {
          kind: 'moon',
          id: 'body-moon',
          name: `Moon (${Math.round(snapshot.moon.illuminationPct)}%)`,
          subtitle: `${snapshot.moon.phaseName} · ${Math.round(snapshot.moon.illuminationPct)}% illuminated`,
          altitude: Math.round(snapshot.moon.altitude * 10) / 10,
          azimuth: Math.round(snapshot.moon.azimuth * 10) / 10,
          ra: snapshot.moon.ra,
          dec: snapshot.moon.dec,
        },
      });
    }

    for (const p of visiblePlanets) {
      rows.push({
        category: 'solar',
        kindLabel: 'Planet',
        target: {
          kind: 'planet',
          id: p.id,
          name: p.name,
          subtitle: `Planet · mag ${p.magnitude > 0 ? '+' : ''}${p.magnitude.toFixed(1)} · ${p.elongationDeg}° from Sun`,
          altitude: Math.round(p.altitude * 10) / 10,
          azimuth: Math.round(p.azimuth * 10) / 10,
          ra: p.ra,
          dec: p.dec,
          magnitude: p.magnitude,
          moonSeparationDeg: p.moonSeparationDeg,
        },
      });
    }

    for (const d of snapshot.deepSkyObjects) {
      rows.push({
        category: 'dso',
        kindLabel: d.type.replace(/_/g, ' '),
        target: {
          kind: 'dso',
          id: d.id,
          name: `${d.id} — ${d.name}`,
          subtitle: `${d.type.replace(/_/g, ' ')} · ${d.constellation} · ${d.distance}`,
          altitude: Math.round(d.altitude * 10) / 10,
          azimuth: Math.round(d.azimuth * 10) / 10,
          ra: d.ra,
          dec: d.dec,
          magnitude: d.magnitude,
          constellation: d.constellation,
          moonSeparationDeg: d.moonSeparationDeg,
          description: d.description,
          imagingTips: d.imagingTips,
          objectGuideId: d.id,
        },
      });
    }

    for (const r of snapshot.meteorRadiants) {
      rows.push({
        category: 'radiant',
        kindLabel: `Meteor radiant (ZHR ${r.zhr})`,
        target: {
          kind: 'radiant',
          id: r.id,
          name: r.name,
          subtitle: `Active meteor shower · Peak ${r.peak} · ZHR ${r.zhr}`,
          altitude: Math.round(r.altitude * 10) / 10,
          azimuth: Math.round(r.azimuth * 10) / 10,
          constellation: r.constellation,
          description: `Meteors appear to radiate from ${r.constellation} at ~${r.speed} km/s. Best viewed 30°–60° away from the radiant.`,
        },
      });
    }

    for (const s of [...snapshot.stars].filter((st) => st.altitude >= 0).sort((a, b) => a.mag - b.mag)) {
      rows.push({
        category: 'star',
        kindLabel: `Star (${s.con})`,
        target: {
          kind: 'star',
          id: s.id,
          name: s.name,
          subtitle: `${s.bayer} · ${s.con} · Bright star`,
          altitude: Math.round(s.altitude * 10) / 10,
          azimuth: Math.round(s.azimuth * 10) / 10,
          ra: s.ra,
          dec: s.dec,
          magnitude: s.mag,
          constellation: s.con,
        },
      });
    }

    for (const pass of (fleet?.passes ?? []).filter(
      (p) =>
        p.id === highlightedPassId ||
        (currentTimeMs >= p.riseTimeMs - 45 * 60_000 && currentTimeMs <= p.setTimeMs + 45 * 60_000),
    )) {
      rows.push({
        category: 'satellite',
        kindLabel: 'Satellite pass',
        target: {
          kind: 'satellite',
          id: pass.id,
          name: pass.name,
          subtitle: `${pass.riseDirection} → ${pass.setDirection} · Max ${pass.maxElevation}°${pass.bestMagnitude !== null ? ` · mag ${pass.bestMagnitude.toFixed(1)}` : ''}`,
          altitude: pass.maxElevation,
          azimuth: pass.maxAzimuth,
          magnitude: pass.bestMagnitude ?? undefined,
          satelliteNoradId: pass.noradId,
          description: describePassIllumination(pass),
        },
      });
    }

    return rows;
  }, [snapshot, visiblePlanets, fleet?.passes, highlightedPassId, currentTimeMs]);

  const filteredDirectoryRows = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    return accessibleDirectoryRows.filter((row) => {
      if (directoryCategory !== 'all' && row.category !== directoryCategory) return false;
      if (!q) return true;
      return (
        row.target.name.toLowerCase().includes(q) ||
        row.kindLabel.toLowerCase().includes(q) ||
        (row.target.constellation?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [accessibleDirectoryRows, directoryCategory, directoryQuery]);

  // Preserve `#sky` origin so "Back to Stargazer" on object guides returns straight here
  const viewingContext: StargazerContext = { ...context, at: currentTimeMs, from: 'sky' };

  return (
    <div
      data-testid="sky-dome-observatory"
      data-night-vision={nightVision ? 'on' : 'off'}
      style={nightVision ? NIGHT_VISION_STYLE : undefined}
      className={cn(
        'space-y-6 transition-colors',
        nightVision && 'rounded-xl p-2 sm:p-3 bg-[#0a0101] text-red-200 ring-1 ring-red-900/80',
      )}
    >
      {/* Top Observatory Control Bar */}
      <section
        aria-label="Sky Dome controls"
        className={cn(
          'container-primary p-4 space-y-4 font-mono',
          nightVision && 'border-red-900/70 bg-red-950/20',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" aria-hidden="true" />
              Interactive Sky Dome &amp; Observatory
            </h2>
            <p className="text-xs text-muted-foreground">
              {formatObservingTime(currentTimeMs, timezone)} · {snapshot.sun.twilightLabel} · {snapshot.stars.length} stars, {visiblePlanets.length} planets, {snapshot.deepSkyObjects.length} DSOs above horizon
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Red Night-Vision Toggle */}
            <button
              type="button"
              aria-pressed={nightVision}
              data-testid="night-vision-toggle"
              onClick={() => setNightVision((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold border transition-colors',
                nightVision
                  ? 'border-red-500 bg-red-900/60 text-red-100'
                  : 'border-border hover:bg-muted/60 text-foreground',
              )}
              title="650nm deep-red palette to preserve outdoor dark adaptation"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              Night Vision: {nightVision ? 'ON' : 'OFF'}
            </button>

            {/* Projection Toggle */}
            <button
              type="button"
              onClick={() => setProjection((p) => (p === 'stereographic' ? 'equidistant' : 'stereographic'))}
              className="px-2.5 py-1.5 rounded text-xs border border-border hover:bg-muted/60 transition-colors"
              title="Toggle dome projection"
            >
              {projection === 'stereographic' ? 'Stereographic' : 'Equidistant'}
            </button>

            {/* Zoom */}
            <div className="inline-flex items-center rounded border border-border overflow-hidden">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoom <= 1}
                onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.35) * 100) / 100))}
                className="px-2 py-1.5 hover:bg-muted/60 disabled:opacity-40"
              >
                <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="px-2 text-xs tabular-nums">{zoom.toFixed(1)}x</span>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoom >= 2.4}
                onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.35) * 100) / 100))}
                className="px-2 py-1.5 hover:bg-muted/60 disabled:opacity-40"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Time Scrubber & Playback Strip */}
        <div className="space-y-2.5 pt-2 border-t border-subtle">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="sky-playback-toggle"
              onClick={handleToggleTimelapse}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold border border-primary/60 bg-primary/15 hover:bg-primary/25 transition-colors"
            >
              {playback.kind === 'idle' ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Time-Lapse
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  {playback.kind === 'pass' ? 'Pause Pass' : 'Pause'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayback({ kind: 'idle' });
                const now = Date.now();
                currentTimeRef.current = now;
                setCurrentTimeMs(now);
              }}
              className="px-2.5 py-1.5 rounded text-xs border border-border hover:bg-muted/60"
            >
              Now
            </button>
            {isNormalNight && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPlayback({ kind: 'idle' });
                    currentTimeRef.current = timelineBounds.duskMs;
                    setCurrentTimeMs(timelineBounds.duskMs);
                  }}
                  className="px-2.5 py-1.5 rounded text-xs border border-border hover:bg-muted/60"
                >
                  Astro Dusk ({formatTime(new Date(timelineBounds.duskMs), timezone)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlayback({ kind: 'idle' });
                    currentTimeRef.current = timelineBounds.dawnMs;
                    setCurrentTimeMs(timelineBounds.dawnMs);
                  }}
                  className="px-2.5 py-1.5 rounded text-xs border border-border hover:bg-muted/60"
                >
                  Astro Dawn ({formatTime(new Date(timelineBounds.dawnMs), timezone)})
                </button>
              </>
            )}

            {/* Facing Compass Presets */}
            <div className="ml-auto flex items-center gap-1 text-xs">
              <Compass className="w-3.5 h-3.5 text-muted-foreground mr-0.5" aria-hidden="true" />
              <span className="text-muted-foreground hidden sm:inline">Face:</span>
              {COMPASS_PRESETS.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => setHeadingDeg(c.heading)}
                  className={cn(
                    'w-7 h-7 rounded text-xs font-bold border transition-colors',
                    Math.abs(headingDeg - c.heading) < 15
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="sky-time-scrubber" className="sr-only">
              Scrub observing time across tonight
            </label>
            <input
              id="sky-time-scrubber"
              data-testid="sky-time-scrubber"
              type="range"
              min={timelineBounds.startMs}
              max={timelineBounds.endMs}
              step={60_000}
              value={Math.max(timelineBounds.startMs, Math.min(timelineBounds.endMs, currentTimeMs))}
              onChange={(e) => {
                setPlayback({ kind: 'idle' });
                const val = Number(e.target.value);
                currentTimeRef.current = val;
                setCurrentTimeMs(val);
              }}
              className="w-full accent-[var(--primary)] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{formatTime(new Date(timelineBounds.startMs), timezone)}</span>
              <span>{isNormalNight ? 'Mid-night' : 'Mid-window'}</span>
              <span>{formatTime(new Date(timelineBounds.endMs), timezone)}</span>
            </div>
          </div>
        </div>

        {/* Layer Toggles & Equipment DSO Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-subtle">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sky Dome layers">
            {LAYER_CONTROLS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={layers[key]}
                onClick={() => toggleLayer(key)}
                className={cn(
                  'px-2 py-1 rounded text-[11px] border transition-colors',
                  layers[key]
                    ? 'border-primary/60 bg-primary/15 text-foreground font-semibold'
                    : 'border-border text-muted-foreground opacity-70 hover:opacity-100',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[11px]">
            <span className="text-muted-foreground">DSO Filter:</span>
            {(['all', 'eyes', 'binoculars', 'telescope'] as const).map((eq) => (
              <button
                key={eq}
                type="button"
                onClick={() => setEquipmentFilter(eq)}
                className={cn(
                  'px-2 py-1 rounded border capitalize transition-colors',
                  equipmentFilter === eq
                    ? 'border-primary bg-primary/15 text-foreground font-semibold'
                    : 'border-border text-muted-foreground hover:text-foreground',
                )}
              >
                {eq}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Split Workspace: Interactive Sky Dome + Inspector & Best Windows */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left/Center: Sky Dome Canvas + Accessible Sky Table Toggle */}
        <div className="xl:col-span-7 space-y-3">
          <SkyDomeCanvas
            snapshot={snapshot}
            layers={layers}
            nightVision={nightVision}
            zoom={zoom}
            bortle={bortle}
            cloudCoverPct={currentCloudPct}
            auroraAssessment={currentAuroraAssessment}
            satellitePasses={fleet?.passes ?? []}
            highlightedPassId={highlightedPassId}
            selectedTargetId={selectedTarget?.id ?? null}
            onHeadingChange={setHeadingDeg}
            onSelectTarget={setSelectedTargetBase}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-muted-foreground px-1">
            <span>
              True north chart · Galactic core alt: {snapshot.galacticCoreAltitude > 0 ? `${snapshot.galacticCoreAltitude}° (visible)` : 'below horizon'}
            </span>
            <button
              type="button"
              onClick={() => setShowAccessibleTable((v) => !v)}
              className="text-primary underline"
            >
              {showAccessibleTable ? 'Hide sky objects table' : 'View accessible sky objects table'}
            </button>
          </div>

          {showAccessibleTable && (
            <div className="container-primary p-4 font-mono text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold uppercase tracking-wider">
                  Currently Above Horizon ({filteredDirectoryRows.length} of {accessibleDirectoryRows.length} · {formatTime(new Date(currentTimeMs), timezone)})
                </h3>
                <input
                  type="search"
                  value={directoryQuery}
                  onChange={(e) => setDirectoryQuery(e.target.value)}
                  aria-label="Filter visible sky objects"
                  placeholder="Filter name, star, DSO…"
                  className="px-2.5 py-1 rounded border border-border bg-background text-xs min-w-[160px] focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter sky objects by category">
                {([
                  ['all', 'All'],
                  ['solar', 'Moon & Planets'],
                  ['dso', 'Deep Sky'],
                  ['star', 'Stars'],
                  ['radiant', 'Meteor Radiants'],
                  ['satellite', 'Satellites'],
                ] as const).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={directoryCategory === cat}
                    onClick={() => setDirectoryCategory(cat)}
                    className={cn(
                      'px-2 py-0.5 rounded border text-[11px] transition-colors',
                      directoryCategory === cat
                        ? 'border-primary bg-primary/15 text-foreground font-semibold'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-subtle text-muted-foreground">
                      <th className="py-1 pr-3">Object</th>
                      <th className="py-1 pr-3">Kind</th>
                      <th className="py-1 pr-3">Alt</th>
                      <th className="py-1 pr-3">Az</th>
                      <th className="py-1 pr-3">Mag</th>
                      <th className="py-1">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {filteredDirectoryRows.map((row) => (
                      <tr key={`${row.category}-${row.target.id}`}>
                        <td className="py-1.5 pr-3 font-bold">{row.target.name}</td>
                        <td className="py-1.5 pr-3 text-muted-foreground">{row.kindLabel}</td>
                        <td className="py-1.5 pr-3">{row.target.altitude.toFixed(1)}°</td>
                        <td className="py-1.5 pr-3">{Math.round(row.target.azimuth)}°</td>
                        <td className="py-1.5 pr-3">
                          {row.target.magnitude !== undefined ? row.target.magnitude.toFixed(1) : '--'}
                        </td>
                        <td className="py-1.5">
                          <button
                            type="button"
                            className="text-primary underline"
                            onClick={() => setSelectedTargetBase(row.target)}
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Target Inspector + Unified Tonight's Best Windows & Aurora Outlook */}
        <div className="xl:col-span-5 space-y-5">
          {/* Selected Target Inspector */}
          <section
            aria-labelledby="target-inspector-heading"
            className={cn(
              'container-primary p-4 space-y-3 font-mono',
              nightVision && 'border-red-900/70 bg-red-950/20',
            )}
          >
            <h3 id="target-inspector-heading" className="text-xs uppercase tracking-wider text-muted-foreground border-b border-subtle pb-2">
              Sky Inspector
            </h3>

            {!selectedTarget ? (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Click any star, planet, Moon, deep-sky object, meteor radiant, or satellite track on the Sky Dome to inspect live coordinates, Moon separation, transit altitude, and finding tips.
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-bold text-primary">{selectedTarget.name}</p>
                  <p className="text-xs text-muted-foreground">{selectedTarget.subtitle}</p>
                </div>

                <p className="text-xs font-semibold">
                  {selectedTarget.belowHorizonNow
                    ? 'Below the horizon at the selected time.'
                    : describeSkyPosition({ altitude: selectedTarget.altitude, azimuth: selectedTarget.azimuth })}
                </p>

                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded bg-muted/50 p-2">
                    <dt className="text-[10px] text-muted-foreground uppercase">Alt / Az</dt>
                    <dd className="font-bold tabular-nums">
                      {selectedTarget.belowHorizonNow
                        ? 'Below horizon'
                        : `${selectedTarget.altitude.toFixed(1)}° / ${Math.round(selectedTarget.azimuth)}°`}
                    </dd>
                  </div>
                  {selectedTarget.ra !== undefined && selectedTarget.dec !== undefined && (
                    <div className="rounded bg-muted/50 p-2">
                      <dt className="text-[10px] text-muted-foreground uppercase">RA / Dec</dt>
                      <dd className="font-bold tabular-nums text-[11px]">
                        {formatRa(selectedTarget.ra)} · {formatDec(selectedTarget.dec)}
                      </dd>
                    </div>
                  )}
                  {selectedTarget.magnitude !== undefined && (
                    <div className="rounded bg-muted/50 p-2">
                      <dt className="text-[10px] text-muted-foreground uppercase">Magnitude</dt>
                      <dd className="font-bold tabular-nums">
                        {selectedTarget.magnitude > 0 ? '+' : ''}{selectedTarget.magnitude.toFixed(1)}
                      </dd>
                    </div>
                  )}
                  {selectedTarget.moonSeparationDeg !== undefined && !selectedTarget.belowHorizonNow && (
                    <div className="rounded bg-muted/50 p-2">
                      <dt className="text-[10px] text-muted-foreground uppercase">Moon Sep</dt>
                      <dd className="font-bold tabular-nums">
                        {selectedTarget.moonSeparationDeg.toFixed(0)}°
                      </dd>
                    </div>
                  )}
                </dl>

                {!selectedTarget.belowHorizonNow &&
                  selectedTarget.moonSeparationDeg !== undefined &&
                  selectedTarget.moonSeparationDeg < 25 &&
                  snapshot.moon.altitude > 0 &&
                  snapshot.moon.illuminationPct > 45 && (
                    <p
                      className={cn(
                        'text-[11px] border-l-2 pl-2',
                        nightVision
                          ? 'text-red-300 border-red-500'
                          : lightTheme
                            ? 'text-amber-800 border-amber-600'
                            : 'text-amber-300 border-amber-500',
                      )}
                    >
                      Moon glare warning: {selectedTarget.moonSeparationDeg.toFixed(0)}° from a {Math.round(snapshot.moon.illuminationPct)}% lit Moon — faint detail will be washed out.
                    </p>
                  )}

                {selectedTarget.description && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {selectedTarget.description}
                  </p>
                )}

                {selectedTarget.imagingTips && (
                  <p className="text-[11px] text-foreground/90 bg-muted/40 rounded p-2">
                    <span className="font-bold uppercase text-primary">Imaging tip: </span>
                    {selectedTarget.imagingTips}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handlePinTarget(selectedTarget)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs border border-primary/50 bg-primary/10 hover:bg-primary/20 font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    {isPinned(selectedTarget.id) ? 'Pinned in Plan' : 'Add to Plan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => exportTargetIcs(selectedTarget)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs border border-border hover:bg-muted/60"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    .ics
                  </button>
                  {selectedTarget.objectGuideId && (
                    <Link
                      href={getStargazerHref(viewingContext, { objectId: selectedTarget.objectGuideId })}
                      className="text-xs text-primary underline ml-auto"
                    >
                      Full Finding Guide →
                    </Link>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Unified Tonight's Best Windows & Aurora Planner */}
          <section
            aria-labelledby="best-windows-heading"
            className={cn(
              'container-primary p-4 space-y-3 font-mono',
              nightVision && 'border-red-900/70 bg-red-950/20',
            )}
          >
            <div className="flex items-center justify-between border-b border-subtle pb-2">
              <h3 id="best-windows-heading" className="text-xs uppercase tracking-wider text-muted-foreground">
                Tonight&apos;s Best Windows &amp; Aurora Outlook
              </h3>
              {auroraStatus === 'loading' && (
                <span className="text-[10px] text-muted-foreground animate-pulse">Loading NOAA Kp…</span>
              )}
              {auroraStatus === 'unavailable' && (
                <button
                  type="button"
                  onClick={() => setAuroraReloadKey((k) => k + 1)}
                  className="text-[11px] text-primary underline"
                >
                  Retry Kp
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {missionWindows.map((win) => (
                <article
                  key={win.kind}
                  className={cn(
                    'rounded border p-3 space-y-1.5 transition-colors',
                    statusTone(win.status, nightVision, lightTheme),
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase font-bold tracking-wider text-foreground">
                      {win.title}
                    </span>
                    <span className="text-xs font-bold tabular-nums">{win.scoreLabel}</span>
                  </div>
                  <p className="text-xs font-bold text-foreground">{win.headline}</p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{win.detail}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    {win.startMs !== null ? (
                      <span className="text-muted-foreground">
                        {formatTime(new Date(win.startMs), timezone)}
                        {win.endMs && win.endMs > win.startMs ? ` – ${formatTime(new Date(win.endMs), timezone)}` : ''}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">No qualifying window</span>
                    )}

                    {win.jumpToMs !== null && (
                      <button
                        type="button"
                        onClick={() => handleJumpWindow(win)}
                        className="text-primary underline font-semibold"
                      >
                        Jump Dome →
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {/* Live Geomagnetic & Solar-Wind Telemetry Footnote */}
            {aurora && aurora.availability !== 'unavailable' && (
              <div className="rounded bg-muted/40 p-2.5 text-[11px] space-y-1 border border-subtle">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-foreground">
                  <span>
                    Mag Lat: <strong>{Math.abs(aurora.geomagneticLatDeg).toFixed(1)}°{aurora.geomagneticLatDeg >= 0 ? 'N' : 'S'}</strong>
                  </span>
                  {aurora.kp.current !== null && (
                    <span>
                      Live Kp: <strong>{aurora.kp.current.toFixed(1)}</strong>
                    </span>
                  )}
                  {aurora.solarWind.available && aurora.solarWind.speedKmS !== null && (
                    <span>
                      Solar Wind: <strong>{aurora.solarWind.speedKmS} km/s</strong>
                      {aurora.solarWind.bzNt !== null ? ` · Bz ${aurora.solarWind.bzNt > 0 ? '+' : ''}${aurora.solarWind.bzNt} nT` : ''}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground">
                  {aurora.viewline
                    ? `NOAA Kp viewline guidance: ~${aurora.viewline.latitude}°${aurora.hemisphere === 'north' ? 'N' : 'S'} (${aurora.viewline.places}). `
                    : ''}
                  Magnetic-latitude horizon estimate — not an OVATION local probability guarantee.{' '}
                  <Link href="/space-weather/aurora-forecast" className="text-primary underline">
                    Full Aurora Map →
                  </Link>
                </p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Lower Analytical Deck: Altitude Transit Curves + Multi-Satellite Studio + Session Plan */}
      <NightTransitChart
        lat={lat}
        lon={lon}
        timeZone={timezone}
        startMs={timelineBounds.startMs}
        endMs={timelineBounds.endMs}
        currentTimeMs={currentTimeMs}
        darkWindow={data.darkWindow}
        hourlyConditions={data.hourlyConditions}
        planets={data.planets}
        satellitePasses={fleet?.passes ?? []}
        selectedTarget={selectedTarget}
        nightVision={nightVision}
        onSeekTime={(ms) => {
          setPlayback({ kind: 'idle' });
          currentTimeRef.current = ms;
          setCurrentTimeMs(ms);
        }}
      />

      <SatellitePassStudio
        fleet={fleet}
        status={fleetStatus}
        onRetry={() => setFleetReloadKey((k) => k + 1)}
        lat={lat}
        lon={lon}
        locationLabel={locationLabel}
        timeZone={timezone}
        hourlyConditions={data.hourlyConditions}
        highlightedPassId={highlightedPassId}
        nightVision={nightVision}
        onSelectPass={handleSelectPass}
        onAnimatePass={handleAnimatePass}
        onPinPass={handlePinPass}
        isPinned={isPinned}
      />

      <ObservingSessionList
        items={sessionItems}
        locationLabel={locationLabel}
        timeZone={timezone}
        nightVision={nightVision}
        onToggleComplete={(id) =>
          persistSession((prev) =>
            prev.map((item) => (item.id === id ? { ...item, completed: !item.completed } : item)),
          )
        }
        onRemove={(id) => persistSession((prev) => prev.filter((item) => item.id !== id))}
        onClearAll={() => persistSession(() => [])}
        onJumpToTime={(ms) => {
          setPlayback({ kind: 'idle' });
          currentTimeRef.current = ms;
          setCurrentTimeMs(ms);
        }}
      />
    </div>
  );
}
