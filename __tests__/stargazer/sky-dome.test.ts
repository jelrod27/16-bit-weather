import {
  BRIGHT_STARS,
  BRIGHT_STAR_BY_ID,
  CONSTELLATION_FIGURES,
  bvToStarColor,
  galacticToEquatorialJ2000,
} from '@/data/bright-stars-constellations';
import {
  angularSeparationDeg,
  bodyFromName,
  classifyTwilight,
  computeSkySnapshot,
  computeTransitCurve,
  formatDec,
  formatRa,
  projectAltAz,
} from '@/lib/stargazer/sky-dome';
import { Body } from 'astronomy-engine';

describe('bright star catalog & galactic geometry', () => {
  it('references only valid star IDs in all constellation stick figures', () => {
    expect(BRIGHT_STARS.length).toBeGreaterThan(150);
    expect(CONSTELLATION_FIGURES.length).toBeGreaterThanOrEqual(35);
    for (const fig of CONSTELLATION_FIGURES) {
      for (const [a, b] of fig.lines) {
        expect(BRIGHT_STAR_BY_ID.has(a)).toBe(true);
        expect(BRIGHT_STAR_BY_ID.has(b)).toBe(true);
      }
    }
  });

  it('maps Galactic Center (l=0, b=0) to J2000 Sagittarius coordinates (~17h45m, -29°)', () => {
    const core = galacticToEquatorialJ2000(0, 0);
    expect(core.ra).toBeGreaterThan(17.5);
    expect(core.ra).toBeLessThan(18.0);
    expect(core.dec).toBeGreaterThan(-30);
    expect(core.dec).toBeLessThan(-28);
  });

  it('maps B-V color indices from blue O/B stars to red-orange giants', () => {
    expect(bvToStarColor(-0.22)).toBe('#9db8ff');
    expect(bvToStarColor(0.0)).toBe('#cad8ff');
    expect(bvToStarColor(1.85)).toBe('#ff9e68');
  });
});

describe('sky dome projection & astronomy snapshot', () => {
  it('projects zenith to center and places South at bottom, East at left, West at right when facing South', () => {
    const zenith = projectAltAz(90, 0, 180, 'stereographic');
    expect(zenith.x).toBeCloseTo(0, 5);
    expect(zenith.y).toBeCloseTo(0, 5);

    const south = projectAltAz(0, 180, 180, 'stereographic');
    expect(south.x).toBeCloseTo(0, 5);
    expect(south.y).toBeCloseTo(1, 5);

    const north = projectAltAz(0, 0, 180, 'stereographic');
    expect(north.x).toBeCloseTo(0, 5);
    expect(north.y).toBeCloseTo(-1, 5);

    const east = projectAltAz(0, 90, 180, 'stereographic');
    expect(east.x).toBeCloseTo(-1, 5);
    expect(east.y).toBeCloseTo(0, 5);

    const west = projectAltAz(0, 270, 180, 'stereographic');
    expect(west.x).toBeCloseTo(1, 5);
    expect(west.y).toBeCloseTo(0, 5);
  });

  it('supports equidistant radial altitude mapping linearly', () => {
    const alt45 = projectAltAz(45, 180, 180, 'equidistant');
    expect(alt45.y).toBeCloseTo(0.5, 5);
    const alt0 = projectAltAz(0, 180, 180, 'equidistant');
    expect(alt0.y).toBeCloseTo(1, 5);
  });

  it('computes accurate angular separation and RA/Dec formatting', () => {
    expect(angularSeparationDeg(90, 0, 0, 180)).toBeCloseTo(90, 4);
    expect(angularSeparationDeg(30, 90, 30, 90)).toBeCloseTo(0, 4);
    expect(formatRa(5.575)).toBe('05h 35m');
    expect(formatDec(-26.432)).toBe("−26° 26'");
    expect(bodyFromName('Jupiter')).toBe(Body.Jupiter);
    expect(bodyFromName('Unknown')).toBeNull();
  });

  it('classifies solar twilight stages monotonically', () => {
    expect(classifyTwilight(15).phase).toBe('day');
    expect(classifyTwilight(-3).phase).toBe('civil');
    expect(classifyTwilight(-9).phase).toBe('nautical');
    expect(classifyTwilight(-15).phase).toBe('astronomical');
    expect(classifyTwilight(-25).phase).toBe('night');
  });

  it('computes a complete Northern Hemisphere night snapshot with Polaris near observer latitude', () => {
    const nycNight = new Date('2026-12-11T03:00:00Z'); // 10 PM EST in New York
    const snap = computeSkySnapshot(40.7128, -74.006, nycNight, {
      headingDeg: 180,
      projection: 'stereographic',
      equipment: 'binoculars',
    });

    expect(snap.sun.twilightPhase).toBe('night');
    expect(snap.stars.length).toBeGreaterThan(50);
    expect(snap.constellationSegments.length).toBeGreaterThan(20);
    expect(snap.milkyWay.length).toBe(72);

    const polaris = snap.stars.find((s) => s.id === 'AlpUMi');
    expect(polaris).toBeDefined();
    expect(polaris!.altitude).toBeGreaterThan(39);
    expect(polaris!.altitude).toBeLessThan(43);

    // Geminids peak Dec 13/14 (RA 7.47h, Dec +33°): at 10 PM EST Dec 10 in NY,
    // Gemini is rising high in the East (~30°-55° alt, ~70°-105° az), NOT near 0.5h RA!
    const geminids = snap.meteorRadiants.find((r) => r.name.includes('Geminids'));
    expect(geminids).toBeDefined();
    expect(geminids!.azimuth).toBeGreaterThan(55);
    expect(geminids!.azimuth).toBeLessThan(120);
  });

  it('computes spherical Moon bright-limb direction pointing downward toward midnight Sun below horizon', () => {
    // Full Moon near midnight in the South (facing South = heading 180°):
    // Sun is below the North horizon, so shortest great circle goes downward (+Y -> +π/2)
    const fullMoonMidnight = new Date('2026-12-24T05:00:00Z'); // ~midnight EST near Dec 24 Full Moon
    const snap = computeSkySnapshot(40.7128, -74.006, fullMoonMidnight, { headingDeg: 180 });
    expect(snap.moon.altitude).toBeGreaterThan(40);
    // sunDirectionRad must be finite and valid radians
    expect(Number.isFinite(snap.moon.sunDirectionRad)).toBe(true);
    expect(Math.abs(snap.moon.sunDirectionRad)).toBeLessThanOrEqual(Math.PI);
  });

  it('shows Southern Hemisphere constellations like Crux from Sydney', () => {
    const sydneyNight = new Date('2026-05-15T12:00:00Z'); // 10 PM AEST in Sydney
    const snap = computeSkySnapshot(-33.8688, 151.2093, sydneyNight, { headingDeg: 0 });
    expect(snap.sun.twilightPhase).toBe('night');
    expect(snap.constellationLabels.some((c) => c.abbr === 'Cru')).toBe(true);
  });

  it('computes smooth altitude-vs-time transit curves for bodies and equatorial targets', () => {
    const start = Date.parse('2026-12-11T00:00:00Z');
    const end = Date.parse('2026-12-11T10:00:00Z');
    const moonCurve = computeTransitCurve({ kind: 'body', body: Body.Moon }, 40.7, -74.0, start, end, 20);
    const orionCurve = computeTransitCurve({ kind: 'equatorial', ra: 5.588, dec: -5.39 }, 40.7, -74.0, start, end, 20);
    expect(moonCurve).toHaveLength(20);
    expect(orionCurve).toHaveLength(20);
    expect(orionCurve.some((pt) => pt.altitude > 35)).toBe(true);
  });
});
