import {
  buildMissionWindows,
  computeGeomagneticLatitude,
  evaluateHourlyAurora,
  resolveKpForInstant,
  type AuroraWindowApiPayload,
} from '@/lib/stargazer/aurora-planner';
import {
  buildObservingIcs,
  formatObservingPlanText,
  parseStoredSessionItems,
  sanitizeDownloadFilename,
} from '@/lib/stargazer/session-export';
import type { StargazerForecast } from '@/lib/stargazer/types';

const BASE_TIME = Date.parse('2026-12-11T04:00:00Z');

function makeAuroraPayload(kp: number, lat: number, lon: number, bzNt = -2): AuroraWindowApiPayload {
  return {
    generatedAt: new Date(BASE_TIME).toISOString(),
    lat,
    lon,
    hemisphere: lat >= 0 ? 'north' : 'south',
    geomagneticLatDeg: computeGeomagneticLatitude(lat, lon),
    kp: {
      current: kp,
      currentTimeTag: new Date(BASE_TIME).toISOString(),
      isEstimate: false,
      stormLabel: kp >= 5 ? 'G1 Minor' : 'Quiet',
      forecastPeak24h: kp,
      forecastBlocks: [
        { timeTag: new Date(BASE_TIME - 3600_000).toISOString(), timeMs: BASE_TIME - 3600_000, kp },
      ],
    },
    viewline: { latitude: kp >= 7 ? 45 : 64, places: 'test', description: 'test' },
    solarWind: {
      available: true,
      speedKmS: 480,
      bzNt,
      densityPcm3: 6,
      timeTag: new Date(BASE_TIME).toISOString(),
      southwardBoost: bzNt <= -5,
    },
    availability: 'ready',
    source: 'NOAA SWPC',
  };
}

describe('aurora geomagnetic planner & mission windows', () => {
  it('computes higher geomagnetic latitude in North America than Europe at similar geographic latitudes', () => {
    const minneapolis = computeGeomagneticLatitude(44.98, -93.26);
    const rome = computeGeomagneticLatitude(41.9, 12.5);
    expect(minneapolis).toBeGreaterThan(53);
    expect(rome).toBeLessThan(43);
  });

  it('rates clear dark high-latitude storm as strong and blocks cloudy or daylight hours', () => {
    const aurora = makeAuroraPayload(7, 64.84, -147.72, -8); // Fairbanks, AK
    const clearDark = evaluateHourlyAurora({
      timeMs: BASE_TIME,
      lat: 64.84,
      lon: -147.72,
      cloudCoverPct: 10,
      isDark: true,
      aurora,
      moonIlluminationPct: 15,
      nowMs: BASE_TIME,
    });
    expect(clearDark.rating).toBe('strong');
    expect(clearDark.lookDirection).toBe('North');
    expect(clearDark.score).toBeGreaterThan(70);

    const cloudy = evaluateHourlyAurora({
      timeMs: BASE_TIME,
      lat: 64.84,
      lon: -147.72,
      cloudCoverPct: 90,
      isDark: true,
      aurora,
      moonIlluminationPct: 15,
      nowMs: BASE_TIME,
    });
    expect(cloudy.rating).toBe('unlikely');

    const daylight = evaluateHourlyAurora({
      timeMs: BASE_TIME,
      lat: 64.84,
      lon: -147.72,
      cloudCoverPct: 0,
      isDark: false,
      aurora,
      moonIlluminationPct: 0,
      nowMs: BASE_TIME,
    });
    expect(daylight.rating).toBe('unlikely');
  });

  it('honestly marks low-latitude quiet geomagnetic nights as unlikely and missing feeds as unavailable', () => {
    const miamiAurora = makeAuroraPayload(2, 25.76, -80.19);
    const res = evaluateHourlyAurora({
      timeMs: BASE_TIME,
      lat: 25.76,
      lon: -80.19,
      cloudCoverPct: 5,
      isDark: true,
      aurora: miamiAurora,
      moonIlluminationPct: 10,
      nowMs: BASE_TIME,
    });
    expect(res.rating).toBe('unlikely');

    const unavailable = evaluateHourlyAurora({
      timeMs: BASE_TIME,
      lat: 47.6,
      lon: -122.3,
      cloudCoverPct: 5,
      isDark: true,
      aurora: null,
      moonIlluminationPct: 10,
      nowMs: BASE_TIME,
    });
    expect(unavailable.rating).toBe('unavailable');
    expect(unavailable.score).toBeNull();

    // Missing cloud cover at high geomagnetic latitude must report unavailable, never possible_horizon
    const missingClouds = evaluateHourlyAurora({
      timeMs: BASE_TIME,
      lat: 64.84,
      lon: -147.72,
      cloudCoverPct: null,
      isDark: true,
      aurora: makeAuroraPayload(6, 64.84, -147.72),
      moonIlluminationPct: 10,
      nowMs: BASE_TIME,
    });
    expect(missingClouds.rating).toBe('unavailable');
    expect(missingClouds.score).toBeNull();

    // Uncovered future hour (>3h from now with no matching 3h forecast block) must return null Kp
    expect(resolveKpForInstant(BASE_TIME + 12 * 3600_000, makeAuroraPayload(7, 64.84, -147.72), BASE_TIME)).toBeNull();

    // Stale current-Kp observation (8h old with no forecast blocks) must expire instead of reusing old Kp
    const stalePayload = makeAuroraPayload(6, 64.84, -147.72);
    stalePayload.kp.forecastBlocks = [];
    expect(resolveKpForInstant(BASE_TIME + 8 * 3600_000, stalePayload, BASE_TIME + 8 * 3600_000)).toBeNull();
  });

  it('builds all four ranked Tonight Mission Windows', () => {
    const forecast: StargazerForecast = {
      score: {
        overall: 84,
        label: 'Excellent',
        color: '#22c55e',
        summary: 'Great clear skies',
        subScores: { cloud: 95, moon: 90, seeing: 75, transparency: 80, ground: 80 },
      },
      bestWindow: {
        startTime: new Date(BASE_TIME),
        endTime: new Date(BASE_TIME + 3 * 3600_000),
        score: 88,
        label: 'Excellent',
        color: '#22c55e',
      },
      nightAverage: 82,
      limitingFactor: null,
      darkWindow: {
        status: 'normal',
        sunset: new Date(BASE_TIME - 2 * 3600_000),
        sunrise: new Date(BASE_TIME + 8 * 3600_000),
        astronomicalDusk: new Date(BASE_TIME - 3600_000),
        astronomicalDawn: new Date(BASE_TIME + 7 * 3600_000),
      },
      moon: {
        phaseName: 'Waxing Crescent',
        phaseAngle: 35,
        illumination: 12,
        rise: null,
        set: null,
        moonUpDuringDarkWindowPercent: 10,
        darkWindowStart: new Date(BASE_TIME - 3600_000),
        darkWindowEnd: new Date(BASE_TIME + 7 * 3600_000),
        nextNewMoon: new Date(BASE_TIME + 14 * 86400_000),
        nextFullMoon: new Date(BASE_TIME + 28 * 86400_000),
      },
      hourlyConditions: [
        {
          time: new Date(BASE_TIME),
          cloudCover: 8,
          cloudCoverLow: 4,
          cloudCoverMid: 4,
          cloudCoverHigh: 0,
          seeing: 2,
          transparency: 2,
          windSpeed: 6,
          humidity: 55,
          temperature: 6,
          dewpoint: 1,
          dewRisk: 'low',
          precipitationProbability: 0,
          weatherCode: 0,
          hourlyScore: 88,
        },
      ],
      planets: [],
      deepSkyHighlights: [],
      skyEvents: [],
      meteorShowers: [],
      location: { lat: 64.84, lon: -147.72, timezone: 'America/Anchorage', displayName: 'Fairbanks' },
      generatedAt: new Date(BASE_TIME - 1800_000).toISOString(),
    };

    const windows = buildMissionWindows({
      forecast,
      aurora: makeAuroraPayload(6, 64.84, -147.72, -6),
      satellitePasses: [
        {
          id: '25544-pass',
          noradId: 25544,
          name: 'ISS (ZARYA)',
          shortName: 'ISS',
          category: 'station',
          color: '#38bdf8',
          riseTimeMs: BASE_TIME + 600_000,
          maxTimeMs: BASE_TIME + 780_000,
          setTimeMs: BASE_TIME + 960_000,
          riseAzimuth: 240,
          riseDirection: 'WSW',
          maxElevation: 68,
          maxAzimuth: 320,
          setAzimuth: 45,
          setDirection: 'NE',
          durationSec: 360,
          sunlitDurationSec: 360,
          visibilityKind: 'visible',
          eclipseEntryMs: null,
          eclipseEntryAltitude: null,
          eclipseExitMs: null,
          eclipseExitAltitude: null,
          bestMagnitude: -3.4,
          observerSunAltitude: -20,
          trajectory: [],
        },
      ],
      nowMs: BASE_TIME,
    });

    expect(windows.map((w) => w.kind)).toEqual(['stargazing', 'astrophotography', 'aurora', 'satellite']);
    expect(windows[0]!.status).toBe('recommended');
    expect(windows[1]!.status).toBe('recommended');
    expect(windows[2]!.status).toBe('recommended');
    expect(windows[3]!.status).toBe('recommended');
    expect(windows[3]!.passId).toBe('25544-pass');
  });

  it('exports valid RFC 5545 .ics calendar data, neutralizes bare-CR injection, and validates stored session items', () => {
    const ics = buildObservingIcs(
      [
        {
          uid: 'iss-1\r\nURL:https://evil.test',
          title: 'ISS Pass, Max 65°',
          startMs: BASE_TIME,
          endMs: BASE_TIME + 360_000,
          locationLabel: 'Fairbanks\rURL:https://evil.test',
          description: 'Rise WSW; peak 65°',
        },
        {
          uid: 'bad-date',
          title: 'Invalid',
          startMs: Number.NaN,
          endMs: BASE_TIME,
          description: 'Should be skipped without throwing',
        },
      ],
      BASE_TIME,
    );
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('SUMMARY:ISS Pass\\, Max 65°');
    expect(ics).not.toContain('\rURL:https://evil.test');
    expect(ics).not.toContain('\nURL:https://evil.test');
    expect(ics).not.toContain('Invalid');
    expect(ics).toContain('END:VCALENDAR');

    expect(sanitizeDownloadFilename('../../evil\r\n.ics')).toBe('evil-.ics');

    const sanitized = parseStoredSessionItems([
      null,
      { id: 'bad', kind: 'unknown', name: 'x', subtitle: 'y', scheduledMs: BASE_TIME, completed: false },
      { id: 'nan-time', kind: 'star', name: 'Vega', subtitle: 'Star', scheduledMs: Number.NaN, completed: false },
      { id: 'huge-time', kind: 'star', name: 'Vega', subtitle: 'Star', scheduledMs: 1e20, completed: false },
      { id: 'ok', kind: 'planet', name: 'Jupiter', subtitle: 'Planet', scheduledMs: BASE_TIME, completed: false },
      { id: 'ok\x07', kind: 'planet', name: 'Duplicate after control strip', subtitle: 'Planet', scheduledMs: BASE_TIME, completed: false },
    ]);
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0]!.id).toBe('ok');

    const text = formatObservingPlanText(
      [
        { id: '2', kind: 'dso', name: 'M42 Orion Nebula', subtitle: 'Nebula', scheduledMs: BASE_TIME + 3600_000, completed: false },
        { id: '1', kind: 'planet', name: 'Jupiter', subtitle: 'Planet', scheduledMs: BASE_TIME, completed: true },
      ],
      'Fairbanks',
      'UTC',
    );
    expect(text.indexOf('Jupiter')).toBeLessThan(text.indexOf('M42 Orion Nebula'));
    expect(text).toContain('[x] Jupiter');
    expect(text).toContain('[ ] M42 Orion Nebula');
  });
});
