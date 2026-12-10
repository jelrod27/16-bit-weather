'use client';

/**
 * Interactive High-DPI HTML5 Canvas Sky Dome Planetarium
 *
 * Renders an all-sky stereographic or azimuthal-equidistant dome with:
 * - Physically tinted twilight sky gradient, Bortle horizon glow, optional aurora ribbon & cloud veil
 * - Projected Galactic Plane (Milky Way), Ecliptic, Celestial Equator & Alt-Az graticule
 * - Curated B-V colored starfield & 40 Northern/Southern constellation asterisms
 * - Sun, phase-accurate Moon, 7 planets (with rings on Saturn), 151 DSOs, and active meteor radiants
 * - Multi-satellite pass trajectories (sunlit vs Earth-shadow eclipsed segments + live moving spacecraft)
 * - Authentic 650nm Red Night-Vision Mode for outdoor dark adaptation
 * - Drag-to-rotate compass heading, zoom, hover tooltips, and click-to-inspect hit-testing
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  projectAltAz,
  type SkyDomeSnapshot,
  type SkyInspectableTarget,
} from '@/lib/stargazer/sky-dome';
import {
  describePassIllumination,
  type SatellitePassDetail,
} from '@/lib/stargazer/satellite-types';
import type { HourlyAuroraAssessment } from '@/lib/stargazer/aurora-planner';
import { cn } from '@/lib/utils';

export interface SkyDomeLayerVisibility {
  stars: boolean;
  constellations: boolean;
  constellationLabels: boolean;
  planets: boolean;
  deepSky: boolean;
  milkyWay: boolean;
  satellites: boolean;
  grid: boolean;
  clouds: boolean;
  auroraGlow: boolean;
}

export interface SkyDomeCanvasProps {
  snapshot: SkyDomeSnapshot;
  layers: SkyDomeLayerVisibility;
  nightVision: boolean;
  zoom: number;
  bortle?: number;
  cloudCoverPct: number | null;
  auroraAssessment: HourlyAuroraAssessment | null;
  satellitePasses: ReadonlyArray<SatellitePassDetail>;
  highlightedPassId: string | null;
  selectedTargetId: string | null;
  onHeadingChange: (headingDeg: number) => void;
  onSelectTarget: (target: SkyInspectableTarget) => void;
}

interface HitCandidate {
  px: number;
  py: number;
  radius: number;
  priority: number;
  target: SkyInspectableTarget;
}

const CARDINAL_POINTS: ReadonlyArray<{ label: string; az: number; major: boolean }> = [
  { label: 'N', az: 0, major: true },
  { label: 'NE', az: 45, major: false },
  { label: 'E', az: 90, major: true },
  { label: 'SE', az: 135, major: false },
  { label: 'S', az: 180, major: true },
  { label: 'SW', az: 225, major: false },
  { label: 'W', az: 270, major: true },
  { label: 'NW', az: 315, major: false },
];

const LANDMARK_STAR_IDS = new Set([
  'AlpCMa', 'AlpCar', 'AlpCen', 'AlpBoo', 'AlpLyr', 'AlpAur', 'BetOri', 'AlpCMi',
  'AlpOri', 'AlpEri', 'BetCen', 'AlpAql', 'AlpCru', 'AlpTau', 'AlpVir', 'AlpSco',
  'BetGem', 'AlpPsA', 'AlpCyg', 'AlpLeo', 'AlpUMi', 'AlpUMa', 'AlpCas', 'AlpPeg',
]);

function nvColor(normal: string, nightVision: boolean, redReplacement = '#ef4444'): string {
  return nightVision ? redReplacement : normal;
}

/**
 * Interpolate a spacecraft's exact Alt/Az along its sampled pass trajectory at `timeMs`.
 */
function interpolatePassPosition(
  pass: SatellitePassDetail,
  timeMs: number,
): { altitude: number; azimuth: number; rangeKm: number; sunlit: boolean; magnitude: number | null } | null {
  const pts = pass.trajectory;
  if (pts.length === 0) return null;
  if (timeMs < pts[0]!.timeMs || timeMs > pts[pts.length - 1]!.timeMs) return null;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (timeMs >= a.timeMs && timeMs <= b.timeMs) {
      const span = b.timeMs - a.timeMs || 1;
      const t = (timeMs - a.timeMs) / span;
      // Handle azimuth wrap-around cleanly across 0°/360°
      let dAz = b.azimuth - a.azimuth;
      if (dAz > 180) dAz -= 360;
      if (dAz < -180) dAz += 360;
      const azimuth = ((a.azimuth + dAz * t) % 360 + 360) % 360;
      return {
        altitude: a.altitude + (b.altitude - a.altitude) * t,
        azimuth,
        rangeKm: Math.round(a.rangeKm + (b.rangeKm - a.rangeKm) * t),
        sunlit: t < 0.5 ? a.sunlit : b.sunlit,
        magnitude: a.magnitude ?? b.magnitude,
      };
    }
  }
  const last = pts[pts.length - 1]!;
  return {
    altitude: last.altitude,
    azimuth: last.azimuth,
    rangeKm: last.rangeKm,
    sunlit: last.sunlit,
    magnitude: last.magnitude,
  };
}

export default function SkyDomeCanvas({
  snapshot,
  layers,
  nightVision,
  zoom,
  bortle,
  cloudCoverPct,
  auroraAssessment,
  satellitePasses,
  highlightedPassId,
  selectedTargetId,
  onHeadingChange,
  onSelectTarget,
}: SkyDomeCanvasProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitCandidatesRef = useRef<HitCandidate[]>([]);
  const lastPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startHeading: number;
    moved: boolean;
  }>({ active: false, startX: 0, startHeading: snapshot.headingDeg, moved: false });

  const [canvasSize, setCanvasSize] = useState(560);
  const [hovered, setHovered] = useState<{ x: number; y: number; target: SkyInspectableTarget } | null>(null);

  // Measure responsive square container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const width = Math.floor(el.clientWidth);
      if (width > 0) setCanvasSize(Math.min(720, Math.max(300, width)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Passes relevant near the current scrubbed timestamp (within ±45 min or explicitly highlighted)
  const visiblePasses = useMemo(() => {
    const nowMs = snapshot.timestamp;
    return satellitePasses.filter((pass) => {
      if (pass.id === highlightedPassId) return true;
      const inWindow = nowMs >= pass.riseTimeMs - 45 * 60_000 && nowMs <= pass.setTimeMs + 45 * 60_000;
      return inWindow;
    });
  }, [satellitePasses, highlightedPassId, snapshot.timestamp]);

  // Draw the full sky dome
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const targetPx = Math.round(canvasSize * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = canvasSize / 2;
    const cy = canvasSize / 2;
    const margin = Math.max(26, canvasSize * 0.055);
    const domeRadius = Math.max(80, canvasSize / 2 - margin);
    const scaledRadius = domeRadius * zoom;

    const toPixel = (nx: number, ny: number): { px: number; py: number } => ({
      px: cx + nx * scaledRadius,
      py: cy + ny * scaledRadius,
    });

    const candidates: HitCandidate[] = [];
    const addCandidate = (candidate: HitCandidate): void => {
      // Apply the same circular dome clip used for drawing so invisible off-edge marks cannot be clicked
      if (Math.hypot(candidate.px - cx, candidate.py - cy) <= domeRadius + 2) {
        candidates.push(candidate);
      }
    };

    // Clear outer backdrop
    ctx.fillStyle = nightVision ? '#080101' : '#050811';
    ctx.fillRect(0, 0, canvasSize, canvasSize);

    // Clip to horizon circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, domeRadius, 0, Math.PI * 2);
    ctx.clip();

    // 1. Sky Dome Twilight / Night Radial Gradient
    const skyGrad = ctx.createRadialGradient(cx, cy, domeRadius * 0.05, cx, cy, domeRadius);
    if (nightVision) {
      skyGrad.addColorStop(0, '#0c0101');
      skyGrad.addColorStop(0.75, '#190303');
      skyGrad.addColorStop(1, '#2b0606');
    } else {
      skyGrad.addColorStop(0, snapshot.sun.skyTopColor);
      skyGrad.addColorStop(0.72, snapshot.sun.skyHorizonColor);
      skyGrad.addColorStop(1, snapshot.sun.skyHorizonColor);
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(cx - domeRadius, cy - domeRadius, domeRadius * 2, domeRadius * 2);

    // Subtle light-pollution horizon rim from Bortle estimate
    if (!nightVision && bortle && bortle >= 5 && snapshot.sun.starVisibilityFactor > 0.5) {
      const lpStrength = Math.min(0.28, (bortle - 4) * 0.05);
      const lpGrad = ctx.createRadialGradient(cx, cy, domeRadius * 0.68, cx, cy, domeRadius);
      lpGrad.addColorStop(0, 'rgba(255, 190, 120, 0)');
      lpGrad.addColorStop(1, `rgba(217, 145, 76, ${lpStrength})`);
      ctx.fillStyle = lpGrad;
      ctx.fillRect(cx - domeRadius, cy - domeRadius, domeRadius * 2, domeRadius * 2);
    }

    // 2. Aurora Horizon Ribbon (poleward horizon when Kp reaches observer)
    if (
      layers.auroraGlow &&
      auroraAssessment &&
      (auroraAssessment.rating === 'strong' ||
        auroraAssessment.rating === 'favorable' ||
        auroraAssessment.rating === 'possible_horizon')
    ) {
      const poleAz = auroraAssessment.lookDirection === 'North' ? 0 : 180;
      const peakAlt = Math.max(12, Math.min(65, auroraAssessment.estimatedArcElevationDeg));
      const poleEdge = projectAltAz(0, poleAz, snapshot.headingDeg, snapshot.projection);
      const polePt = toPixel(poleEdge.x, poleEdge.y);
      const arcReach = scaledRadius * (0.28 + (peakAlt / 90) * 0.55);
      const auroraAlpha =
        auroraAssessment.rating === 'strong'
          ? 0.42
          : auroraAssessment.rating === 'favorable'
            ? 0.28
            : 0.16;

      const aurGrad = ctx.createRadialGradient(polePt.px, polePt.py, 4, polePt.px, polePt.py, arcReach);
      if (nightVision) {
        aurGrad.addColorStop(0, `rgba(220, 38, 38, ${auroraAlpha})`);
        aurGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      } else {
        aurGrad.addColorStop(0, `rgba(52, 211, 153, ${auroraAlpha})`);
        aurGrad.addColorStop(0.55, `rgba(16, 185, 129, ${auroraAlpha * 0.55})`);
        aurGrad.addColorStop(0.82, `rgba(168, 85, 247, ${auroraAlpha * 0.28})`);
        aurGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      }
      ctx.fillStyle = aurGrad;
      ctx.fillRect(cx - domeRadius, cy - domeRadius, domeRadius * 2, domeRadius * 2);
    }

    // 3. Galactic Plane (Milky Way Band)
    if (layers.milkyWay && snapshot.sun.starVisibilityFactor > 0.35) {
      const mwPoints = snapshot.milkyWay;
      const visScale = snapshot.sun.starVisibilityFactor * (bortle && bortle >= 7 ? 0.55 : 1);
      for (let i = 0; i < mwPoints.length; i++) {
        const a = mwPoints[i]!;
        const b = mwPoints[(i + 1) % mwPoints.length]!;
        if (a.altitude < -6 && b.altitude < -6) continue;
        const pa = toPixel(a.x, a.y);
        const pb = toPixel(b.x, b.y);
        if (Math.hypot(pa.px - pb.px, pa.py - pb.py) > domeRadius * 0.45) continue;

        const avgBright = ((a.brightness + b.brightness) / 2) * visScale;
        ctx.save();
        ctx.lineCap = 'round';
        // Outer wide diffuse band
        ctx.strokeStyle = nightVision
          ? `rgba(185, 28, 28, ${0.06 * avgBright})`
          : `rgba(165, 195, 255, ${0.09 * avgBright})`;
        ctx.lineWidth = Math.max(18, domeRadius * 0.14 * zoom);
        ctx.beginPath();
        ctx.moveTo(pa.px, pa.py);
        ctx.lineTo(pb.px, pb.py);
        ctx.stroke();

        // Inner brighter galactic core ribbon
        ctx.strokeStyle = nightVision
          ? `rgba(239, 68, 68, ${0.08 * avgBright})`
          : `rgba(219, 234, 254, ${0.12 * avgBright})`;
        ctx.lineWidth = Math.max(8, domeRadius * 0.055 * zoom);
        ctx.beginPath();
        ctx.moveTo(pa.px, pa.py);
        ctx.lineTo(pb.px, pb.py);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Alt-Az Graticule, Local Meridian, Ecliptic & Celestial Equator
    if (layers.grid) {
      ctx.save();
      ctx.strokeStyle = nightVision ? 'rgba(220, 38, 38, 0.22)' : 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      for (const altRing of [30, 60]) {
        const ref = projectAltAz(altRing, snapshot.headingDeg, snapshot.headingDeg, snapshot.projection);
        const rPx = Math.hypot(ref.x, ref.y) * scaledRadius;
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = nightVision ? 'rgba(248, 113, 113, 0.55)' : 'rgba(148, 163, 184, 0.55)';
        ctx.font = '10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${altRing}°`, cx + 4, cy - rPx + 11);
      }

      // Zenith crosshair
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy);
      ctx.lineTo(cx + 5, cy);
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx, cy + 5);
      ctx.stroke();

      // Local N-S Meridian
      const northRim = projectAltAz(0, 0, snapshot.headingDeg, snapshot.projection);
      const southRim = projectAltAz(0, 180, snapshot.headingDeg, snapshot.projection);
      const pn = toPixel(northRim.x, northRim.y);
      const ps = toPixel(southRim.x, southRim.y);
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(pn.px, pn.py);
      ctx.lineTo(ps.px, ps.py);
      ctx.stroke();

      // Ecliptic curve
      ctx.strokeStyle = nightVision ? 'rgba(248, 113, 113, 0.35)' : 'rgba(251, 191, 36, 0.35)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= snapshot.ecliptic.length; i++) {
        const pt = snapshot.ecliptic[i % snapshot.ecliptic.length]!;
        if (pt.altitude < -2) {
          started = false;
          continue;
        }
        const p = toPixel(pt.x, pt.y);
        if (!started) {
          ctx.moveTo(p.px, p.py);
          started = true;
        } else {
          ctx.lineTo(p.px, p.py);
        }
      }
      ctx.stroke();

      // Celestial Equator
      ctx.strokeStyle = nightVision ? 'rgba(185, 28, 28, 0.25)' : 'rgba(96, 165, 250, 0.24)';
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      started = false;
      for (let i = 0; i <= snapshot.celestialEquator.length; i++) {
        const pt = snapshot.celestialEquator[i % snapshot.celestialEquator.length]!;
        if (pt.altitude < -2) {
          started = false;
          continue;
        }
        const p = toPixel(pt.x, pt.y);
        if (!started) {
          ctx.moveTo(p.px, p.py);
          started = true;
        } else {
          ctx.lineTo(p.px, p.py);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. Constellation Stick Figures & Labels
    if (layers.constellations) {
      ctx.save();
      ctx.strokeStyle = nightVision
        ? `rgba(220, 38, 38, ${0.32 * snapshot.sun.starVisibilityFactor})`
        : `rgba(125, 175, 255, ${0.34 * snapshot.sun.starVisibilityFactor})`;
      ctx.lineWidth = 1.1;
      for (const seg of snapshot.constellationSegments) {
        const p1 = toPixel(seg.from.x, seg.from.y);
        const p2 = toPixel(seg.to.x, seg.to.y);
        ctx.beginPath();
        ctx.moveTo(p1.px, p1.py);
        ctx.lineTo(p2.px, p2.py);
        ctx.stroke();
      }
      if (layers.constellationLabels && snapshot.sun.starVisibilityFactor > 0.25) {
        ctx.fillStyle = nightVision
          ? 'rgba(248, 113, 113, 0.55)'
          : 'rgba(147, 197, 253, 0.56)';
        ctx.font = '600 9px monospace';
        ctx.textAlign = 'center';
        for (const label of snapshot.constellationLabels) {
          const p = toPixel(label.x, label.y);
          ctx.fillText(label.name.toUpperCase(), p.px, p.py);
        }
      }
      ctx.restore();
    }

    // 6. Bright Starfield
    if (layers.stars) {
      const starAlpha = Math.max(0.18, snapshot.sun.starVisibilityFactor);
      for (const star of snapshot.stars) {
        if (star.altitude < 0) continue;
        const p = toPixel(star.x, star.y);
        const isSelected = selectedTargetId === star.id;
        const radius = Math.max(1.1, Math.min(4.2, (4.3 - star.mag) * 0.72));
        const fill = nvColor(star.color, nightVision, '#f87171');

        // Soft bloom for 1st magnitude stars
        if (star.mag <= 1.25) {
          const glow = ctx.createRadialGradient(p.px, p.py, 0.5, p.px, p.py, radius * 3.8);
          glow.addColorStop(0, nightVision ? `rgba(248, 113, 113, ${0.55 * starAlpha})` : `${star.color}88`);
          glow.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.px, p.py, radius * 3.8, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.globalAlpha = starAlpha;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(p.px, p.py, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (isSelected) {
          ctx.strokeStyle = nvColor('#38bdf8', nightVision, '#fca5a5');
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p.px, p.py, radius + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        if ((LANDMARK_STAR_IDS.has(star.id) && star.altitude > 6 && starAlpha > 0.35) || isSelected) {
          ctx.fillStyle = nightVision ? 'rgba(252, 165, 165, 0.85)' : 'rgba(226, 232, 240, 0.82)';
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(star.name, p.px + radius + 4, p.py + 3);
        }

        addCandidate({
          px: p.px,
          py: p.py,
          radius: Math.max(9, radius + 6),
          priority: 1,
          target: {
            kind: 'star',
            id: star.id,
            name: star.name,
            subtitle: `${star.bayer} · ${star.con} · Bright star`,
            altitude: Math.round(star.altitude * 10) / 10,
            azimuth: Math.round(star.azimuth * 10) / 10,
            ra: star.ra,
            dec: star.dec,
            magnitude: star.mag,
            constellation: star.con,
          },
        });
      }
    }

    // 7. Deep-Sky Objects
    if (layers.deepSky && snapshot.sun.starVisibilityFactor > 0.3) {
      for (const dso of snapshot.deepSkyObjects) {
        const p = toPixel(dso.x, dso.y);
        const isSelected = selectedTargetId === dso.id;
        const stroke = isSelected
          ? nvColor('#fde047', nightVision, '#fecaca')
          : nvColor('#34d399', nightVision, '#ef4444');

        ctx.save();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = isSelected ? 2 : 1.25;
        if (dso.type.includes('galaxy')) {
          ctx.beginPath();
          ctx.ellipse(p.px, p.py, 5.5, 3, -0.5, 0, Math.PI * 2);
          ctx.stroke();
        } else if (dso.type.includes('cluster')) {
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.arc(p.px, p.py, 4.5, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // Nebula / supernova remnant diamond
          ctx.beginPath();
          ctx.moveTo(p.px, p.py - 5);
          ctx.lineTo(p.px + 5, p.py);
          ctx.lineTo(p.px, p.py + 5);
          ctx.lineTo(p.px - 5, p.py);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();

        if (dso.magnitude <= 6.2 || isSelected || zoom >= 1.5) {
          ctx.fillStyle = nightVision ? 'rgba(248, 113, 113, 0.85)' : 'rgba(110, 231, 183, 0.85)';
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(dso.id, p.px + 7, p.py + 3);
        }

        addCandidate({
          px: p.px,
          py: p.py,
          radius: 11,
          priority: 2,
          target: {
            kind: 'dso',
            id: dso.id,
            name: `${dso.id} — ${dso.name}`,
            subtitle: `${dso.type.replace(/_/g, ' ')} · ${dso.constellation} · ${dso.distance}`,
            altitude: Math.round(dso.altitude * 10) / 10,
            azimuth: Math.round(dso.azimuth * 10) / 10,
            ra: dso.ra,
            dec: dso.dec,
            magnitude: dso.magnitude,
            constellation: dso.constellation,
            moonSeparationDeg: dso.moonSeparationDeg,
            description: dso.description,
            imagingTips: dso.imagingTips,
            objectGuideId: dso.id,
          },
        });
      }
    }

    // 8. Active Meteor Shower Radiants
    if (layers.deepSky || layers.constellations) {
      for (const rad of snapshot.meteorRadiants) {
        const p = toPixel(rad.x, rad.y);
        ctx.save();
        ctx.strokeStyle = nvColor('#f472b6', nightVision, '#f87171');
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(p.px + Math.cos(a) * 3, p.py + Math.sin(a) * 3);
          ctx.lineTo(p.px + Math.cos(a) * 8, p.py + Math.sin(a) * 8);
          ctx.stroke();
        }
        ctx.fillStyle = nvColor('#f9a8d4', nightVision, '#fca5a5');
        ctx.font = '9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`✦ ${rad.name.replace(' Radiant', '')}`, p.px + 9, p.py + 3);
        ctx.restore();

        addCandidate({
          px: p.px,
          py: p.py,
          radius: 12,
          priority: 2.5,
          target: {
            kind: 'radiant',
            id: rad.id,
            name: rad.name,
            subtitle: `Active meteor shower · Peak ${rad.peak} · ZHR ${rad.zhr}`,
            altitude: Math.round(rad.altitude * 10) / 10,
            azimuth: Math.round(rad.azimuth * 10) / 10,
            constellation: rad.constellation,
            description: `Meteors appear to radiate from ${rad.constellation} at ~${rad.speed} km/s. Best viewed 30°–60° away from the radiant.`,
          },
        });
      }
    }

    // 9. Planets
    if (layers.planets) {
      for (const planet of snapshot.planets) {
        if (planet.altitude < 0) continue;
        const p = toPixel(planet.x, planet.y);
        const isSelected = selectedTargetId === planet.id;
        const r = Math.max(4, Math.min(7.5, 5.5 - planet.magnitude * 0.45));
        const fill = nvColor(planet.color, nightVision, '#fca5a5');

        // Glow
        const glow = ctx.createRadialGradient(p.px, p.py, 1, p.px, p.py, r * 3);
        glow.addColorStop(0, nightVision ? 'rgba(248, 113, 113, 0.55)' : `${planet.color}99`);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.px, p.py, r * 3, 0, Math.PI * 2);
        ctx.fill();

        // Saturn rings
        if (planet.hasRings) {
          ctx.save();
          ctx.strokeStyle = fill;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(p.px, p.py, r * 2.1, r * 0.72, -0.35, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(p.px, p.py, r, 0, Math.PI * 2);
        ctx.fill();

        if (isSelected) {
          ctx.strokeStyle = nvColor('#38bdf8', nightVision, '#fecaca');
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(p.px, p.py, r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = nvColor('#fef08a', nightVision, '#fecaca');
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(planet.name, p.px + r + 5, p.py + 3.5);

        addCandidate({
          px: p.px,
          py: p.py,
          radius: 14,
          priority: 3,
          target: {
            kind: 'planet',
            id: planet.id,
            name: planet.name,
            subtitle: `Planet · mag ${planet.magnitude > 0 ? '+' : ''}${planet.magnitude.toFixed(1)} · ${planet.elongationDeg}° from Sun`,
            altitude: Math.round(planet.altitude * 10) / 10,
            azimuth: Math.round(planet.azimuth * 10) / 10,
            ra: planet.ra,
            dec: planet.dec,
            magnitude: planet.magnitude,
            moonSeparationDeg: planet.moonSeparationDeg,
          },
        });
      }
    }

    // 10. Moon (with accurate illumination phase & glare halo)
    if (layers.planets && snapshot.moon.altitude >= -1) {
      const mp = toPixel(snapshot.moon.x, snapshot.moon.y);
      const mr = 9.5;
      const glareRadius = mr * (2.2 + (snapshot.moon.illuminationPct / 100) * 5.5);
      const glare = ctx.createRadialGradient(mp.px, mp.py, mr * 0.6, mp.px, mp.py, glareRadius);
      glare.addColorStop(
        0,
        nightVision
          ? `rgba(239, 68, 68, ${0.12 + (snapshot.moon.illuminationPct / 100) * 0.25})`
          : `rgba(241, 245, 249, ${0.14 + (snapshot.moon.illuminationPct / 100) * 0.28})`,
      );
      glare.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glare;
      ctx.beginPath();
      ctx.arc(mp.px, mp.py, glareRadius, 0, Math.PI * 2);
      ctx.fill();

      // Dark lunar disk
      ctx.save();
      ctx.beginPath();
      ctx.arc(mp.px, mp.py, mr, 0, Math.PI * 2);
      ctx.fillStyle = nightVision ? '#2a0606' : '#1e293b';
      ctx.fill();

      // Lit lunar fraction oriented along sunDirectionRad
      ctx.clip();
      ctx.translate(mp.px, mp.py);
      ctx.rotate(snapshot.moon.sunDirectionRad);
      const frac = snapshot.moon.illuminationPct / 100;
      ctx.fillStyle = nvColor('#f8fafc', nightVision, '#fca5a5');
      // Bright limb hemisphere on +X side
      ctx.beginPath();
      ctx.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2);
      const terminatorRx = Math.abs(1 - 2 * frac) * mr;
      ctx.ellipse(0, 0, terminatorRx, mr, 0, Math.PI / 2, -Math.PI / 2, frac < 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = nvColor('rgba(226, 232, 240, 0.7)', nightVision, 'rgba(248, 113, 113, 0.8)');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mp.px, mp.py, mr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = nvColor('#f8fafc', nightVision, '#fecaca');
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`Moon ${Math.round(snapshot.moon.illuminationPct)}%`, mp.px + mr + 5, mp.py + 4);

      addCandidate({
        px: mp.px,
        py: mp.py,
        radius: 16,
        priority: 3.5,
        target: {
          kind: 'moon',
          id: 'body-moon',
          name: 'Moon',
          subtitle: `${snapshot.moon.phaseName} · ${Math.round(snapshot.moon.illuminationPct)}% illuminated`,
          altitude: Math.round(snapshot.moon.altitude * 10) / 10,
          azimuth: Math.round(snapshot.moon.azimuth * 10) / 10,
          ra: snapshot.moon.ra,
          dec: snapshot.moon.dec,
        },
      });
    }

    // 11. Sun (when above horizon)
    if (layers.planets && snapshot.sun.altitude >= -1) {
      const sp = toPixel(snapshot.sun.x, snapshot.sun.y);
      const sGlow = ctx.createRadialGradient(sp.px, sp.py, 2, sp.px, sp.py, 26);
      sGlow.addColorStop(0, nightVision ? 'rgba(248, 113, 113, 0.9)' : 'rgba(253, 224, 71, 0.95)');
      sGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sGlow;
      ctx.beginPath();
      ctx.arc(sp.px, sp.py, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = nvColor('#fef08a', nightVision, '#fca5a5');
      ctx.beginPath();
      ctx.arc(sp.px, sp.py, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // 12. Satellite Pass Trajectories & Animated Spacecraft Reticle
    if (layers.satellites && visiblePasses.length > 0) {
      for (const pass of visiblePasses) {
        const isHighlighted = pass.id === highlightedPassId || selectedTargetId === pass.id;
        const color = nvColor(pass.color, nightVision, '#f87171');
        const pts = pass.trajectory;
        if (pts.length < 2) continue;

        ctx.save();
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i]!;
          const b = pts[i + 1]!;
          const pa = projectAltAz(a.altitude, a.azimuth, snapshot.headingDeg, snapshot.projection);
          const pb = projectAltAz(b.altitude, b.azimuth, snapshot.headingDeg, snapshot.projection);
          const p1 = toPixel(pa.x, pa.y);
          const p2 = toPixel(pb.x, pb.y);

          ctx.beginPath();
          ctx.moveTo(p1.px, p1.py);
          ctx.lineTo(p2.px, p2.py);
          if (a.sunlit && b.sunlit) {
            ctx.setLineDash([]);
            ctx.strokeStyle = color;
            ctx.lineWidth = isHighlighted ? 2.8 : 1.8;
            ctx.globalAlpha = isHighlighted ? 0.96 : 0.72;
          } else {
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = nightVision ? '#7f1d1d' : '#64748b';
            ctx.lineWidth = isHighlighted ? 1.8 : 1.2;
            ctx.globalAlpha = 0.65;
          }
          ctx.stroke();
        }
        ctx.restore();

        // Peak elevation marker + clickable label
        const peakPt = pts.reduce((best, cur) => (cur.altitude > best.altitude ? cur : best), pts[0]!);
        const peakProj = projectAltAz(peakPt.altitude, peakPt.azimuth, snapshot.headingDeg, snapshot.projection);
        const peakPx = toPixel(peakProj.x, peakProj.y);

        ctx.save();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(peakPx.px, peakPx.py, isHighlighted ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = isHighlighted ? 'bold 11px monospace' : '10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${pass.shortName} ${pass.maxElevation}°`, peakPx.px + 7, peakPx.py - 5);

        // Eclipse entry/exit marker if pass crosses Earth's shadow
        if (pass.eclipseEntryMs !== null) {
          const ePt = interpolatePassPosition(pass, pass.eclipseEntryMs);
          if (ePt) {
            const eProj = projectAltAz(ePt.altitude, ePt.azimuth, snapshot.headingDeg, snapshot.projection);
            const ePx = toPixel(eProj.x, eProj.y);
            ctx.strokeStyle = nvColor('#f97316', nightVision, '#fca5a5');
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(ePx.px - 4, ePx.py - 4);
            ctx.lineTo(ePx.px + 4, ePx.py + 4);
            ctx.moveTo(ePx.px + 4, ePx.py - 4);
            ctx.lineTo(ePx.px - 4, ePx.py + 4);
            ctx.stroke();
          }
        }

        // Live spacecraft reticle if current scrubbed time is inside this pass!
        const livePos = interpolatePassPosition(pass, snapshot.timestamp);
        if (livePos) {
          const liveProj = projectAltAz(livePos.altitude, livePos.azimuth, snapshot.headingDeg, snapshot.projection);
          const livePx = toPixel(liveProj.x, liveProj.y);
          ctx.strokeStyle = nightVision
            ? livePos.sunlit
              ? '#f87171'
              : '#991b1b'
            : livePos.sunlit
              ? color
              : '#94a3b8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(livePx.px, livePx.py, 9, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = nightVision
            ? livePos.sunlit
              ? '#fecaca'
              : '#7f1d1d'
            : livePos.sunlit
              ? '#ffffff'
              : '#94a3b8';
          ctx.beginPath();
          ctx.arc(livePx.px, livePx.py, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        addCandidate({
          px: peakPx.px,
          py: peakPx.py,
          radius: 15,
          priority: 4,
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
    }

    // 13. Subtle Forecast Cloud Cover Veil
    if (layers.clouds && cloudCoverPct !== null && cloudCoverPct > 15) {
      const veilOpacity = Math.min(0.42, ((cloudCoverPct - 15) / 85) * 0.42);
      const cloudGrad = ctx.createRadialGradient(cx, cy, domeRadius * 0.1, cx, cy, domeRadius);
      cloudGrad.addColorStop(
        0,
        nightVision
          ? `rgba(80, 12, 12, ${veilOpacity * 0.6})`
          : `rgba(148, 163, 184, ${veilOpacity * 0.45})`,
      );
      cloudGrad.addColorStop(
        1,
        nightVision
          ? `rgba(60, 8, 8, ${veilOpacity})`
          : `rgba(100, 116, 139, ${veilOpacity})`,
      );
      ctx.fillStyle = cloudGrad;
      ctx.fillRect(cx - domeRadius, cy - domeRadius, domeRadius * 2, domeRadius * 2);
    }

    ctx.restore(); // End circular dome clip

    // 14. Outer Horizon Rim & Cardinal / Intercardinal Compass Labels
    ctx.strokeStyle = nightVision ? 'rgba(220, 38, 38, 0.7)' : 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, domeRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Azimuth tick marks every 15°
    for (let az = 0; az < 360; az += 15) {
      const rel = ((az - snapshot.headingDeg) * Math.PI) / 180;
      const sinR = Math.sin(rel);
      const cosR = Math.cos(rel);
      const tickLen = az % 45 === 0 ? 7 : 4;
      ctx.strokeStyle = nightVision ? 'rgba(239, 68, 68, 0.55)' : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = az % 90 === 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + sinR * domeRadius, cy + cosR * domeRadius);
      ctx.lineTo(cx + sinR * (domeRadius + tickLen), cy + cosR * (domeRadius + tickLen));
      ctx.stroke();
    }

    for (const c of CARDINAL_POINTS) {
      const rel = ((c.az - snapshot.headingDeg) * Math.PI) / 180;
      const labelR = domeRadius + (c.major ? 16 : 14);
      const lx = cx + Math.sin(rel) * labelR;
      const ly = cy + Math.cos(rel) * labelR;
      ctx.fillStyle =
        c.label === 'N'
          ? nvColor('#f87171', nightVision, '#fca5a5')
          : c.major
            ? nvColor('#e2e8f0', nightVision, '#ef4444')
            : nvColor('#94a3b8', nightVision, '#b91c1c');
      ctx.font = c.major ? 'bold 12px monospace' : '10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.label, lx, ly);
    }

    hitCandidatesRef.current = candidates;

    // Revalidate or clear hover tooltip whenever candidates change (e.g., layer toggled or time scrubbed)
    const ptr = lastPointerRef.current;
    if (ptr && !dragStateRef.current.active) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const px = (ptr.clientX - rect.left) * (canvasSize / rect.width);
        const py = (ptr.clientY - rect.top) * (canvasSize / rect.height);
        let best: HitCandidate | null = null;
        let bestScore = Infinity;
        for (const c of candidates) {
          const dist = Math.hypot(px - c.px, py - c.py);
          if (dist <= c.radius) {
            const weighted = dist - c.priority * 2.5;
            if (weighted < bestScore) {
              bestScore = weighted;
              best = c;
            }
          }
        }
        setHovered(best ? { x: best.px, y: best.py, target: best.target } : null);
      } else {
        setHovered(null);
      }
    }
  }, [
    snapshot,
    layers,
    nightVision,
    zoom,
    bortle,
    cloudCoverPct,
    auroraAssessment,
    visiblePasses,
    highlightedPassId,
    selectedTargetId,
    canvasSize,
  ]);

  const findNearestCandidate = useCallback(
    (clientX: number, clientY: number): HitCandidate | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const scaleX = canvasSize / rect.width;
      const scaleY = canvasSize / rect.height;
      const x = (clientX - rect.left) * scaleX;
      const y = (clientY - rect.top) * scaleY;

      let best: HitCandidate | null = null;
      let bestScore = Infinity;
      for (const c of hitCandidatesRef.current) {
        const dist = Math.hypot(x - c.px, y - c.py);
        if (dist <= c.radius) {
          const weighted = dist - c.priority * 2.5;
          if (weighted < bestScore) {
            bestScore = weighted;
            best = c;
          }
        }
      }
      return best;
    },
    [canvasSize],
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      active: true,
      startX: event.clientX,
      startHeading: snapshot.headingDeg,
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    lastPointerRef.current = { clientX: event.clientX, clientY: event.clientY };
    if (dragStateRef.current.active) {
      const dx = event.clientX - dragStateRef.current.startX;
      if (Math.abs(dx) > 4) {
        dragStateRef.current.moved = true;
        const nextHeading = ((dragStateRef.current.startHeading - dx * 0.45) % 360 + 360) % 360;
        onHeadingChange(Math.round(nextHeading));
      }
      setHovered(null);
      return;
    }

    const hit = findNearestCandidate(event.clientX, event.clientY);
    if (hit) {
      setHovered({ x: hit.px, y: hit.py, target: hit.target });
    } else {
      setHovered(null);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    if (!wasMoved) {
      const hit = findNearestCandidate(event.clientX, event.clientY);
      if (hit) {
        onSelectTarget(hit.target);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative flex items-center justify-center w-full rounded-lg overflow-hidden border',
        nightVision ? 'border-red-900/70 bg-[#080101]' : 'border-border bg-[#050811]',
      )}
    >
      <div className="relative" style={{ width: canvasSize, height: canvasSize }}>
        <canvas
          ref={canvasRef}
          data-testid="sky-dome-canvas"
          aria-label={`Interactive all-sky dome view facing ${snapshot.headingDeg} degrees with ${snapshot.stars.length} visible stars and ${snapshot.planets.length} planets`}
          style={{ width: canvasSize, height: canvasSize }}
          className="block cursor-grab active:cursor-grabbing touch-none select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragStateRef.current.active = false;
            lastPointerRef.current = null;
            setHovered(null);
          }}
          onPointerLeave={() => {
            dragStateRef.current.active = false;
            lastPointerRef.current = null;
            setHovered(null);
          }}
        />

        {/* Hover Tooltip (positioned in exact canvas-local coordinates) */}
        {hovered && (
          <div
            className={cn(
              'pointer-events-none absolute z-10 px-2.5 py-1.5 rounded text-xs font-mono shadow-lg border max-w-[220px]',
              nightVision
                ? 'bg-red-950/95 border-red-700 text-red-100'
                : 'bg-slate-950/95 border-slate-600 text-slate-100',
            )}
            style={{
              left: Math.min(canvasSize - 230, Math.max(12, hovered.x + 14)),
              top: Math.max(12, hovered.y - 46),
            }}
          >
            <p className="font-bold truncate">{hovered.target.name}</p>
            <p className="text-[10px] opacity-80">
              Alt {hovered.target.altitude.toFixed(1)}° · Az {hovered.target.azimuth.toFixed(0)}°
              {hovered.target.magnitude !== undefined ? ` · mag ${hovered.target.magnitude.toFixed(1)}` : ''}
            </p>
          </div>
        )}
      </div>

      {/* Top-Left HUD Badge */}
      <div
        className={cn(
          'pointer-events-none absolute top-3 left-3 px-2.5 py-1.5 rounded text-[11px] font-mono backdrop-blur-sm border',
          nightVision
            ? 'bg-red-950/80 border-red-800/70 text-red-200'
            : 'bg-slate-950/75 border-slate-700/70 text-slate-200',
        )}
      >
        <div className="font-bold uppercase tracking-wider">{snapshot.sun.twilightLabel}</div>
        <div className="text-[10px] opacity-80">
          Sun {snapshot.sun.altitude.toFixed(1)}° · Moon {Math.round(snapshot.moon.illuminationPct)}%
          {cloudCoverPct !== null ? ` · Clouds ${Math.round(cloudCoverPct)}%` : ''}
        </div>
      </div>

      {/* Bottom-Right Drag Hint */}
      <div
        className={cn(
          'pointer-events-none absolute bottom-3 right-3 px-2 py-1 rounded text-[10px] font-mono border',
          nightVision
            ? 'bg-red-950/75 border-red-900/60 text-red-300'
            : 'bg-slate-950/70 border-slate-800 text-slate-300',
        )}
      >
        Drag to rotate · Click object to inspect
      </div>
    </div>
  );
}
