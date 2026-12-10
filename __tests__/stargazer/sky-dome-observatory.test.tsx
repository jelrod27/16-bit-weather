import { fireEvent, render, screen, within } from '@testing-library/react';
import SkyDomeObservatory from '@/components/stargazer/sky-dome/SkyDomeObservatory';
import type { StargazerContext } from '@/lib/stargazer/context';
import type { StargazerForecast } from '@/lib/stargazer/types';

jest.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ theme: 'clear-sky', setTheme: jest.fn() }),
}));

const BASE_MS = Date.parse('2026-12-11T03:00:00Z');

const sampleForecast: StargazerForecast = {
  score: {
    overall: 82,
    label: 'Excellent',
    color: '#22c55e',
    summary: 'Clear winter night.',
    subScores: { cloud: 90, moon: 85, seeing: 75, transparency: 80, ground: 80 },
  },
  bestWindow: {
    startTime: new Date(BASE_MS),
    endTime: new Date(BASE_MS + 3 * 3600_000),
    score: 85,
    label: 'Excellent',
    color: '#22c55e',
  },
  nightAverage: 80,
  limitingFactor: null,
  darkWindow: {
    status: 'normal',
    sunset: new Date(BASE_MS - 3 * 3600_000),
    sunrise: new Date(BASE_MS + 8 * 3600_000),
    astronomicalDusk: new Date(BASE_MS - 1.5 * 3600_000),
    astronomicalDawn: new Date(BASE_MS + 6.5 * 3600_000),
  },
  moon: {
    phaseName: 'Waxing Crescent',
    phaseAngle: 30,
    illumination: 10,
    rise: null,
    set: null,
    moonUpDuringDarkWindowPercent: 5,
    darkWindowStart: new Date(BASE_MS - 1.5 * 3600_000),
    darkWindowEnd: new Date(BASE_MS + 6.5 * 3600_000),
    nextNewMoon: new Date(BASE_MS + 25 * 86400_000),
    nextFullMoon: new Date(BASE_MS + 10 * 86400_000),
  },
  hourlyConditions: [
    {
      time: new Date(BASE_MS),
      cloudCover: 12,
      cloudCoverLow: 5,
      cloudCoverMid: 7,
      cloudCoverHigh: 0,
      seeing: 2,
      transparency: 2,
      windSpeed: 8,
      humidity: 50,
      temperature: 4,
      dewpoint: -2,
      dewRisk: 'low',
      precipitationProbability: 0,
      weatherCode: 0,
      hourlyScore: 85,
    },
  ],
  planets: [
    {
      name: 'Jupiter',
      rise: null,
      set: null,
      peakAltitude: 65,
      peakTime: new Date(BASE_MS),
      magnitude: -2.6,
      constellation: 'Gemini',
      notes: 'very bright',
    },
  ],
  deepSkyHighlights: [],
  skyEvents: [],
  meteorShowers: [],
  location: {
    lat: 40.7128,
    lon: -74.006,
    timezone: 'America/New_York',
    displayName: 'New York, NY',
    bortle: 8,
  },
  generatedAt: new Date(BASE_MS - 600_000).toISOString(),
};

const sampleContext: StargazerContext = {
  coordinates: { lat: 40.7128, lon: -74.006 },
  invalidCoordinates: false,
  label: 'New York, NY',
  at: BASE_MS,
  equipment: 'binoculars',
  timeZone: 'America/New_York',
  from: 'start',
};

const originalFetch = globalThis.fetch;

beforeEach(() => {
  window.localStorage.clear();
  // Mock canvas 2d context in jsdom
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

describe('SkyDomeObservatory UI', () => {
  it('renders dome controls, toggles Night Vision mode, loads satellites & aurora, and pins inspected objects', async () => {
    const liveMs = Date.now();
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/stargazer/satellites')) {
        return {
          ok: true,
          json: async () => ({
            generatedAt: new Date(liveMs).toISOString(),
            satellites: [],
            liveStates: {
              '25544': {
                noradId: 25544,
                name: 'ISS (ZARYA)',
                shortName: 'ISS',
                category: 'station',
                color: '#38bdf8',
                timestampMs: liveMs,
                subLat: 35.2,
                subLon: -80.4,
                altitudeKm: 420,
                velocityKmS: 7.66,
                rangeKm: 980,
                altitudeDeg: 18,
                azimuthDeg: 215,
                aboveHorizon: true,
                sunlit: true,
                footprintRadiusDeg: 20.1,
                groundTrackSegments: [[
                  { lat: 30, lon: -90, timeMs: liveMs - 120_000, sunlit: true },
                  { lat: 35.2, lon: -80.4, timeMs: liveMs, sunlit: true },
                  { lat: 40, lon: -70, timeMs: liveMs + 120_000, sunlit: true },
                ]],
              },
            },
            passes: [
              {
                id: '25544-test',
                noradId: 25544,
                name: 'ISS (ZARYA)',
                shortName: 'ISS',
                category: 'station',
                color: '#38bdf8',
                riseTimeMs: liveMs + 600_000,
                maxTimeMs: liveMs + 780_000,
                setTimeMs: liveMs + 960_000,
                riseAzimuth: 245,
                riseDirection: 'WSW',
                maxElevation: 62,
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
                bestMagnitude: -3.2,
                observerSunAltitude: -22,
                trajectory: [
                  { timeMs: liveMs + 600_000, altitude: 12, azimuth: 245, rangeKm: 1200, sunlit: true, magnitude: -1.8 },
                  { timeMs: liveMs + 780_000, altitude: 62, azimuth: 320, rangeKm: 460, sunlit: true, magnitude: -3.2 },
                  { timeMs: liveMs + 960_000, altitude: 11, azimuth: 45, rangeKm: 1300, sunlit: true, magnitude: -1.6 },
                ],
              },
            ],
            availability: { status: 'ready', loadedCount: 1, totalCount: 6 },
            source: 'CelesTrak',
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          generatedAt: new Date(BASE_MS).toISOString(),
          lat: 40.7128,
          lon: -74.006,
          hemisphere: 'north',
          geomagneticLatDeg: 50.8,
          kp: {
            current: 4.3,
            currentTimeTag: new Date(BASE_MS).toISOString(),
            isEstimate: false,
            stormLabel: 'Active',
            forecastPeak24h: 5.0,
            forecastBlocks: [{ timeTag: new Date(BASE_MS).toISOString(), timeMs: BASE_MS, kp: 5.0 }],
          },
          viewline: { latitude: 50, places: 'Canadian border', description: 'US-Canada border' },
          solarWind: { available: true, speedKmS: 510, bzNt: -4.2, densityPcm3: 7.5, timeTag: new Date(BASE_MS).toISOString(), southwardBoost: false },
          availability: 'ready',
          source: 'NOAA SWPC',
        }),
      } as Response;
    });

    render(<SkyDomeObservatory data={sampleForecast} context={sampleContext} />);

    expect(screen.getByTestId('sky-dome-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('sky-dome-observatory')).toHaveAttribute('data-night-vision', 'off');

    // Toggle Red Night-Vision mode
    fireEvent.click(screen.getByTestId('night-vision-toggle'));
    expect(screen.getByTestId('sky-dome-observatory')).toHaveAttribute('data-night-vision', 'on');

    // Verify lazy satellite pass, live ground track, & aurora telemetry rendered
    expect(await screen.findByText(/LIVE TRACK: ISS \(ZARYA\)/)).toBeInTheDocument();
    expect((await screen.findAllByText(/ISS \(ZARYA\)/)).length).toBeGreaterThanOrEqual(2);
    expect(await screen.findByText(/510 km\/s/)).toBeInTheDocument();

    // Open accessible sky directory, verify Stars category works via keyboard, inspect & pin an object
    fireEvent.click(screen.getByRole('button', { name: /View accessible sky objects table/i }));
    const categoryGroup = screen.getByRole('group', { name: 'Filter sky objects by category' });
    fireEvent.click(within(categoryGroup).getByRole('button', { name: 'Stars' }));
    const starInspectButtons = screen.getAllByRole('button', { name: 'Inspect' });
    expect(starInspectButtons.length).toBeGreaterThan(10);
    fireEvent.click(starInspectButtons[0]!);

    const addButtons = screen.getAllByRole('button', { name: /Add to Plan/i });
    fireEvent.click(addButtons[0]!);
    expect(await screen.findByText(/My Tonight's Observing Plan \(0\/1\)/)).toBeInTheDocument();
  });

  it('degrades honestly with retry buttons when satellite or aurora feeds fail', async () => {
    globalThis.fetch = jest.fn(async () => ({ ok: false, status: 502 } as Response));

    render(<SkyDomeObservatory data={sampleForecast} context={sampleContext} />);

    expect(await screen.findByText(/Live satellite orbital elements could not be loaded/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry satellite fleet/i })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Retry Kp/i })).toBeInTheDocument();
  });
});
