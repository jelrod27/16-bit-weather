import {
  SATELLITE_CATALOG,
  azimuthToCompass16,
  computeLiveSatelliteState,
  computeSatellitePasses,
  isSatelliteSunlit,
  parseTleResponse,
} from '@/lib/stargazer/satellite-fleet';
import { interpolateLiveSatelliteState } from '@/lib/stargazer/satellite-types';
import { Body, GeoVector, MakeTime, RotateVector, Rotation_EQJ_EQD } from 'astronomy-engine';

// Valid ISS TLE fixture (epoch near late 2026)
const SAMPLE_ISS_TLE_TEXT = `ISS (ZARYA)
1 25544U 98067A   26344.50000000  .00016717  00000-0  30100-3 0  9991
2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49815350480001`;

describe('satellite fleet orbital mechanics & pass predictor', () => {
  it('parses valid 3-line CelesTrak TLE responses and rejects mismatched NORAD IDs or invalid input', () => {
    const parsed = parseTleResponse(SAMPLE_ISS_TLE_TEXT, 25544, 'ISS (ZARYA)');
    expect(parsed).not.toBeNull();
    expect(parsed!.noradId).toBe(25544);
    expect(parsed!.name).toBe('ISS (ZARYA)');
    expect(parsed!.line1.startsWith('1 25544U')).toBe(true);
    expect(parsed!.line2.startsWith('2 25544')).toBe(true);

    // Mismatched NORAD ID must be rejected
    expect(parseTleResponse(SAMPLE_ISS_TLE_TEXT, 48274, 'Tiangong (CSS)')).toBeNull();
    expect(parseTleResponse('Not a TLE', 25544, 'ISS')).toBeNull();
  });

  it('accurately separates sunlit vs Earth-shadow (umbra) spacecraft positions', () => {
    const date = new Date('2026-12-10T12:00:00Z');
    const astroTime = MakeTime(date);
    const sunEqd = RotateVector(Rotation_EQJ_EQD(astroTime), GeoVector(Body.Sun, astroTime, true));
    const len = Math.hypot(sunEqd.x, sunEqd.y, sunEqd.z);
    const ux = sunEqd.x / len;
    const uy = sunEqd.y / len;
    const uz = sunEqd.z / len;

    // Directly on sunward side at 420 km altitude -> sunlit
    const r = 6800;
    expect(isSatelliteSunlit({ x: ux * r, y: uy * r, z: uz * r }, date)).toBe(true);

    // Directly on anti-solar axis inside Earth's shadow cylinder -> eclipsed
    expect(isSatelliteSunlit({ x: -ux * r, y: -uy * r, z: -uz * r }, date)).toBe(false);

    // Night side, but displaced perpendicular by 7500 km (> 6378 km Earth radius) -> sunlit
    // Construct an orthogonal vector
    const px = -uy;
    const py = ux;
    const pLen = Math.hypot(px, py) || 1;
    expect(
      isSatelliteSunlit(
        {
          x: -ux * 6800 + (px / pLen) * 7500,
          y: -uy * 6800 + (py / pLen) * 7500,
          z: -uz * 6800,
        },
        date,
      ),
    ).toBe(true);
  });

  it('maps azimuths to 16-point compass directions', () => {
    expect(azimuthToCompass16(0)).toBe('N');
    expect(azimuthToCompass16(90)).toBe('E');
    expect(azimuthToCompass16(225)).toBe('SW');
    expect(azimuthToCompass16(359)).toBe('N');
  });

  it('propagates live telemetry and antimeridian-split 1-orbit ground tracks', () => {
    const parsed = parseTleResponse(SAMPLE_ISS_TLE_TEXT, 25544, 'ISS')!;
    const iss = SATELLITE_CATALOG[0]!;
    const state = computeLiveSatelliteState(iss, parsed, 40.7128, -74.006, new Date('2026-12-10T18:00:00Z'));

    expect(state).not.toBeNull();
    expect(state!.altitudeKm).toBeGreaterThan(350);
    expect(state!.altitudeKm).toBeLessThan(500);
    expect(state!.velocityKmS).toBeGreaterThan(7.0);
    expect(state!.velocityKmS).toBeLessThan(8.2);
    expect(state!.groundTrackSegments.length).toBeGreaterThanOrEqual(1);

    // Verify no segment jumps across the ±180° antimeridian
    for (const seg of state!.groundTrackSegments) {
      for (let i = 1; i < seg.length; i++) {
        expect(Math.abs(seg[i]!.lon - seg[i - 1]!.lon)).toBeLessThanOrEqual(180);
      }
    }
  });

  it('computes detailed passes with dense trajectories and altitude constraints', () => {
    const parsed = parseTleResponse(SAMPLE_ISS_TLE_TEXT, 25544, 'ISS')!;
    const iss = SATELLITE_CATALOG[0]!;
    const passes = computeSatellitePasses(iss, parsed, 40.7128, -74.006, new Date('2026-12-10T12:00:00Z'), {
      days: 2,
      minElevationDeg: 10,
      includeNonVisible: true,
      maxPasses: 5,
    });

    expect(passes.length).toBeGreaterThan(0);
    for (const pass of passes) {
      expect(pass.maxElevation).toBeGreaterThanOrEqual(10);
      expect(pass.trajectory.length).toBeGreaterThanOrEqual(2);
      expect(pass.setTimeMs).toBeGreaterThan(pass.riseTimeMs);
    }

    // Requests 7 seconds apart assign identical stable pass IDs
    const shifted = computeSatellitePasses(iss, parsed, 40.7128, -74.006, new Date('2026-12-10T12:00:07Z'), {
      days: 2,
      minElevationDeg: 10,
      includeNonVisible: true,
      maxPasses: 5,
    });
    expect(shifted[0]!.id).toBe(passes[0]!.id);

    // Live ground-track interpolation expires cleanly past final sample instead of jumping backward
    const state = computeLiveSatelliteState(iss, parsed, 40.7128, -74.006, new Date('2026-12-10T18:00:00Z'))!;
    expect(interpolateLiveSatelliteState(state, Date.parse('2026-12-10T22:00:00Z'))).toBeNull();
  });
});
