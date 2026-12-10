'use client';

/**
 * Interactive Altitude-vs-Time Night Transit Chart
 *
 * Plots elevation curves (0°–90°) across tonight's observing window for:
 * - Moon
 * - Top visible Planets
 * - Currently inspected Star or Deep-Sky Object
 * Overlaid with astronomical dark-window shading, hourly Open-Meteo cloud cover bars,
 * NOAA Kp badges, satellite pass vertical markers, and a synchronized clickable time cursor.
 */

import React, { useMemo } from 'react';
import { Body } from 'astronomy-engine';
import {
  bodyFromName,
  computeTransitCurve,
  type SkyInspectableTarget,
} from '@/lib/stargazer/sky-dome';
import { formatTime } from '@/lib/stargazer/format';
import type { DarkWindow, HourlyCondition, PlanetVisibility } from '@/lib/stargazer/types';
import type { SatellitePassDetail } from '@/lib/stargazer/satellite-types';
import { cn } from '@/lib/utils';

export interface NightTransitChartProps {
  lat: number;
  lon: number;
  timeZone?: string;
  startMs: number;
  endMs: number;
  currentTimeMs: number;
  darkWindow: DarkWindow;
  hourlyConditions: ReadonlyArray<HourlyCondition>;
  planets: ReadonlyArray<PlanetVisibility>;
  satellitePasses: ReadonlyArray<SatellitePassDetail>;
  selectedTarget: SkyInspectableTarget | null;
  nightVision: boolean;
  onSeekTime: (timeMs: number) => void;
}

interface ChartSeries {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  points: Array<{ timeMs: number; altitude: number }>;
}

const PLANET_COLORS: Record<string, string> = {
  Venus: '#fef08a',
  Mars: '#f97352',
  Jupiter: '#f59e0b',
  Saturn: '#eab308',
  Mercury: '#cbd5e1',
  Uranus: '#22d3ee',
  Neptune: '#60a5fa',
};

export default function NightTransitChart({
  lat,
  lon,
  timeZone = 'UTC',
  startMs,
  endMs,
  currentTimeMs,
  darkWindow,
  hourlyConditions,
  planets,
  satellitePasses,
  selectedTarget,
  nightVision,
  onSeekTime,
}: NightTransitChartProps): React.JSX.Element {
  const width = 760;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const spanMs = Math.max(3600_000, endMs - startMs);

  const toX = (ms: number): number => padL + Math.max(0, Math.min(1, (ms - startMs) / spanMs)) * plotW;
  const toY = (altDeg: number): number => padT + plotH - (Math.max(0, Math.min(90, altDeg)) / 90) * plotH;

  // Precompute static Moon + top planet transit curves (independent of nightVision & selectedTarget)
  const baseCurves = useMemo(() => {
    const out: Array<{ id: string; label: string; baseColor: string; dashed?: boolean; points: Array<{ timeMs: number; altitude: number }> }> = [];
    out.push({
      id: 'moon',
      label: 'Moon',
      baseColor: '#e2e8f0',
      dashed: true,
      points: computeTransitCurve({ kind: 'body', body: Body.Moon }, lat, lon, startMs, endMs, 40),
    });

    for (const p of planets.slice(0, 3)) {
      const body = bodyFromName(p.name);
      if (!body) continue;
      out.push({
        id: `planet-${p.name}`,
        label: p.name,
        baseColor: PLANET_COLORS[p.name] ?? '#fbbf24',
        points: computeTransitCurve({ kind: 'body', body }, lat, lon, startMs, endMs, 40),
      });
    }
    return out;
  }, [lat, lon, startMs, endMs, planets]);

  // Key selected equatorial transit curve on stable primitives so scrubbing doesn't recompute 40 samples
  const selectedKind = selectedTarget?.kind;
  const selectedId = selectedTarget?.id;
  const selectedLabel = selectedTarget?.name.split(' — ')[0] ?? selectedTarget?.name;
  const selectedRa = selectedTarget?.ra;
  const selectedDec = selectedTarget?.dec;

  const selectedCurve = useMemo(() => {
    if (
      !selectedId ||
      !selectedLabel ||
      (selectedKind !== 'dso' && selectedKind !== 'star') ||
      selectedRa === undefined ||
      selectedDec === undefined
    ) {
      return null;
    }
    return {
      id: selectedId,
      label: selectedLabel,
      baseColor: '#34d399',
      dashed: false,
      points: computeTransitCurve(
        { kind: 'equatorial', ra: selectedRa, dec: selectedDec },
        lat,
        lon,
        startMs,
        endMs,
        40,
      ),
    };
  }, [lat, lon, startMs, endMs, selectedKind, selectedId, selectedLabel, selectedRa, selectedDec]);

  const series = useMemo<ChartSeries[]>(() => {
    const combined = selectedCurve ? [...baseCurves, selectedCurve] : baseCurves;
    return combined.map((item) => ({
      id: item.id,
      label: item.label,
      dashed: item.dashed,
      color: nightVision
        ? item.id === 'moon'
          ? '#fca5a5'
          : item.id === selectedCurve?.id
            ? '#f87171'
            : '#ef4444'
        : item.baseColor,
      points: item.points,
    }));
  }, [baseCurves, selectedCurve, nightVision]);

  const darkStartMs = new Date(darkWindow.astronomicalDusk).getTime();
  const darkEndMs = new Date(darkWindow.astronomicalDawn).getTime();
  const hasDarkShade = darkWindow.status !== 'none' && darkEndMs > darkStartMs;

  const passesInSpan = useMemo(
    () => satellitePasses.filter((p) => p.maxTimeMs >= startMs && p.maxTimeMs <= endMs),
    [satellitePasses, startMs, endMs],
  );

  // Build evenly spaced time axis ticks (~6 ticks)
  const ticks = useMemo(() => {
    const count = 6;
    return Array.from({ length: count }, (_, i) => {
      const ratio = i / (count - 1);
      const ms = startMs + ratio * spanMs;
      return { ms, x: padL + ratio * plotW, label: formatTime(new Date(ms), timeZone) };
    });
  }, [startMs, spanMs, timeZone, padL, plotW]);

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clickRatio = ((event.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padL, Math.min(width - padR, clickRatio));
    const ratio = (clampedX - padL) / plotW;
    const nextMs = Math.round(startMs + ratio * spanMs);
    if (Number.isFinite(nextMs)) onSeekTime(nextMs);
  };

  const cursorInRange = currentTimeMs >= startMs && currentTimeMs <= endMs;

  return (
    <section
      aria-labelledby="transit-chart-heading"
      className={cn(
        'container-primary p-4 sm:p-5 space-y-3 font-mono',
        nightVision && 'border-red-900/70 bg-red-950/20 text-red-200',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle pb-2.5">
        <div>
          <h2 id="transit-chart-heading" className="text-sm font-bold uppercase tracking-wider">
            Altitude &amp; Cloud Transit Curves
          </h2>
          <p className="text-xs text-muted-foreground">
            Click anywhere on the timeline to scrub the Sky Dome · shaded band marks astronomical darkness.
            {!cursorInRange && ' (Selected time is outside this plot window.)'}
          </p>
        </div>

        {/* Legend (dark pill chip keeps luminous curve colors readable on light & dark themes) */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {series.map((s) => (
            <span
              key={s.id}
              className={cn(
                'inline-flex items-center gap-1.5 px-2 py-0.5 rounded border',
                nightVision
                  ? 'bg-red-950/80 border-red-900/70 text-red-200'
                  : 'bg-slate-900 border-slate-700/70 text-slate-100',
              )}
            >
              <span
                className="inline-block w-3.5 h-0"
                style={{
                  borderTop: s.dashed ? `2px dashed ${s.color}` : `2px solid ${s.color}`,
                }}
                aria-hidden="true"
              />
              {s.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-500/40" aria-hidden="true" />
            Cloud %
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[520px] h-auto cursor-crosshair select-none rounded bg-[#060b16]"
          role="img"
          aria-label="Altitude versus time chart for Moon, visible planets, selected target, and hourly cloud cover"
          onClick={handleSvgClick}
        >
          {/* Base Plot Background */}
          <rect x={padL} y={padT} width={plotW} height={plotH} fill={nightVision ? '#120303' : '#0a1226'} />

          {/* Astronomical Darkness Shading */}
          {hasDarkShade && (
            <rect
              x={toX(Math.max(startMs, darkStartMs))}
              y={padT}
              width={Math.max(0, toX(Math.min(endMs, darkEndMs)) - toX(Math.max(startMs, darkStartMs)))}
              height={plotH}
              fill={nightVision ? 'rgba(0,0,0,0.55)' : 'rgba(2,6,23,0.72)'}
            />
          )}

          {/* Hourly Cloud Cover Bars (intersect centered 1h sample window with plot interval before pixel conversion) */}
          {hourlyConditions.map((h, i) => {
            const tMs = typeof h.time === 'string' ? Date.parse(h.time) : h.time.getTime();
            if (h.cloudCover === null) return null;
            const segStart = Math.max(startMs, tMs - 1800_000);
            const segEnd = Math.min(endMs, tMs + 1800_000);
            if (segEnd <= segStart) return null;
            const barH = (h.cloudCover / 100) * (plotH * 0.45);
            const x1 = toX(segStart);
            const x2 = toX(segEnd);
            const barW = Math.max(1, x2 - x1 - 1.5);
            return (
              <rect
                key={i}
                x={x1}
                y={padT + plotH - barH}
                width={barW}
                height={barH}
                fill={nightVision ? 'rgba(185,28,28,0.22)' : 'rgba(148,163,184,0.20)'}
              />
            );
          })}

          {/* Horizontal Elevation Grid Lines (30°, 60°, 90°) */}
          {[0, 30, 60, 90].map((alt) => (
            <g key={alt}>
              <line
                x1={padL}
                y1={toY(alt)}
                x2={width - padR}
                y2={toY(alt)}
                stroke={nightVision ? 'rgba(220,38,38,0.2)' : 'rgba(148,163,184,0.18)'}
                strokeDasharray={alt === 0 ? undefined : '3 4'}
              />
              <text
                x={padL - 6}
                y={toY(alt) + 3}
                fill={nightVision ? '#fca5a5' : '#94a3b8'}
                fontSize={10}
                textAnchor="end"
              >
                {alt}°
              </text>
            </g>
          ))}

          {/* Satellite Pass Markers */}
          {passesInSpan.map((pass) => {
            const px = toX(pass.maxTimeMs);
            return (
              <g key={pass.id}>
                <line
                  x1={px}
                  y1={padT}
                  x2={px}
                  y2={padT + plotH}
                  stroke={nightVision ? '#f87171' : pass.color}
                  strokeWidth={1.2}
                  strokeDasharray="2 3"
                  opacity={0.8}
                />
                <circle cx={px} cy={toY(pass.maxElevation)} r={3.5} fill={nightVision ? '#fecaca' : pass.color} />
              </g>
            );
          })}

          {/* Elevation Curves */}
          {series.map((s) => {
            const dParts: string[] = [];
            let penDown = false;
            for (const pt of s.points) {
              if (pt.altitude < 0) {
                penDown = false;
                continue;
              }
              const x = toX(pt.timeMs).toFixed(1);
              const y = toY(pt.altitude).toFixed(1);
              dParts.push(`${penDown ? 'L' : 'M'}${x},${y}`);
              penDown = true;
            }
            if (dParts.length === 0) return null;
            return (
              <path
                key={s.id}
                d={dParts.join(' ')}
                fill="none"
                stroke={s.color}
                strokeWidth={s.id === selectedTarget?.id ? 2.5 : 1.75}
                strokeDasharray={s.dashed ? '5 4' : undefined}
              />
            );
          })}

          {/* Active Scrubbed Time Cursor (hidden when selected time lies outside plotted span) */}
          {cursorInRange && (
            <>
              <line
                x1={toX(currentTimeMs)}
                y1={padT}
                x2={toX(currentTimeMs)}
                y2={padT + plotH}
                stroke={nightVision ? '#fecaca' : '#38bdf8'}
                strokeWidth={2}
              />
              <circle
                cx={toX(currentTimeMs)}
                cy={padT + 4}
                r={4}
                fill={nightVision ? '#fecaca' : '#38bdf8'}
              />
            </>
          )}

          {/* Time Axis Ticks */}
          {ticks.map((tick, idx) => (
            <text
              key={idx}
              x={tick.x}
              y={height - 8}
              fill={nightVision ? '#fca5a5' : '#94a3b8'}
              fontSize={10}
              textAnchor={idx === 0 ? 'start' : idx === ticks.length - 1 ? 'end' : 'middle'}
            >
              {tick.label}
            </text>
          ))}
        </svg>
      </div>
    </section>
  );
}
