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
  isDateInShowerWindow,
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

  it('gates active meteor showers by cataloged activeStart/activeEnd including New Year wrap', () => {
    // Perseids: Jul 17 – Aug 24
    expect(isDateInShowerWindow(new Date('2026-07-20T03:00:00Z'), 'Jul 17', 'Aug 24')).toBe(true);
    expect(isDateInShowerWindow(new Date('2026-08-27T03:00:00Z'), 'Jul 17', 'Aug 24')).toBe(false);
    // Quadrantids: Dec 28 – Jan 12 (crosses New Year)
    expect(isDateInShowerWindow(new Date('2026-12-30T03:00:00Z'), 'Dec 28', 'Jan 12')).toBe(true);
    expect(isDateInShowerWindow(new Date('2027-01-05T03:00:00Z'), 'Dec 28', 'Jan 12')).toBe(true);
    expect(isDateInShowerWindow(new Date('2026-02-01T03:00:00Z'), 'Dec 28', 'Jan 12')).toBe(false);
  });

  it('deterministically points the Moon bright-limb direction toward the Sun in both projections', () => {
    // Evening Waxing Crescent on 2026-12-12 22:30 UTC (5:30 PM EST in New York):
    // Sun has just set in WSW (~242° az, -9° alt), Moon sits higher in WSW/SW.
    // Facing West (heading 270°), the horizon below the Moon is toward +Y (+π/2 ≈ +1.57 rad).
    // Facing East (heading 90°), that same direction rotates 180° to -Y (-π/2 ≈ -1.57 rad).
    const eveningCrescent = new Date('2026-12-12T22:30:00Z');
    const stereoWest = computeSkySnapshot(40.7128, -74.006, eveningCrescent, {
      headingDeg: 270,
      projection: 'stereographic',
    });
    const equidistWest = computeSkySnapshot(40.7128, -74.006, eveningCrescent, {
      headingDeg: 270,
      projection: 'equidistant',
    });
    const stereoEast = computeSkySnapshot(40.7128, -74.006, eveningCrescent, {
      headingDeg: 90,
      projection: 'stereographic',
    });

    expect(stereoWest.moon.altitude).toBeGreaterThan(5);
    expect(stereoWest.sun.altitude).toBeLessThan(0);
    // Pointing downward toward setting Sun (+Y ≈ +π/2) — rejects constant 0 or inverted -π/2
    expect(stereoWest.moon.sunDirectionRad).toBeGreaterThan(1.1);
    expect(stereoWest.moon.sunDirectionRad).toBeLessThan(2.0);
    expect(equidistWest.moon.sunDirectionRad).toBeGreaterThan(1.1);
    expect(equidistWest.moon.sunDirectionRad).toBeLessThan(2.0);
    // Rotating dome 180° flips bright-limb direction to -π/2
    expect(stereoEast.moon.sunDirectionRad).toBeLessThan(-1.1);
    expect(stereoEast.moon.sunDirectionRad).toBeGreaterThan(-2.0);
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
