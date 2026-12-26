/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET as getBrief } from '@/app/api/aviation/flight-brief/route';
import { GET as getBoard } from '@/app/api/aviation/airport-misery/route';
import { GET as getTrip } from '@/app/api/travel/trip-score/route';
import { fetchAviationAlertsFromNOAA } from '@/lib/services/aviation-noaa-service';

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}));
jest.mock('@/lib/error-utils', () => ({ captureError: jest.fn(), logRouteError: jest.fn() }));

const den = 'KDEN 011200Z 18008KT 10SM SCT050 21/12 A2992';
const jfk = 'KJFK 011200Z 18008KT 10SM SCT050 21/12 A2992';

function area(hazard: string, lon = -105, severity = 'MOD') {
  return {
    hazard, tag: '1C', severity, geometryType: 'AREA', forecastHour: 0,
    validTime: new Date(Date.now() - 60_000).toISOString(), expireTime: Math.floor(Date.now() / 1000) + 3600,
    coords: [
      { lat: '39', lon: String(lon - 1) }, { lat: '39', lon: String(lon + 1) },
      { lat: '41', lon: String(lon + 1) }, { lat: '41', lon: String(lon - 1) },
    ],
  };
}

async function scoreRoute(metars: string, sigmets: unknown = [], airmetStatus = 200, airmets: unknown = []) {
  jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
    if (String(url).includes('/metar?')) return new Response(metars);
    // NOAA's domestic airsigmet endpoint returns SIGMETs even with type=airmet.
    const request = new URL(String(url));
    if (request.pathname.endsWith('/airsigmet')) return Response.json(sigmets);
    if (request.pathname.endsWith('/gairmet') && request.searchParams.get('fore') === '0') {
      return Response.json(airmets, { status: airmetStatus });
    }
    throw new Error('Unexpected advisory endpoint');
  });
  const brief = await getBrief(new NextRequest('http://localhost/api/aviation/flight-brief?origin=DEN&dest=JFK'));
  const trip = await getTrip(new NextRequest('http://localhost/api/travel/trip-score?origin=DEN&destination=JFK&mode=fly'));
  expect(brief.status).toBe(200);
  expect(trip.status).toBe(200);
  return { brief: await brief.json(), trip: await trip.json() };
}

afterEach(() => jest.restoreAllMocks());

it.each(['', den, `${den}\nKJFK 011200Z NIL`])('does not score missing or unknown observations as clear (%s)', async metars => {
  const { brief, trip } = await scoreRoute(metars);
  expect(brief).toMatchObject({ level: 'unavailable', score: null });
  expect(brief.drivers).not.toContainEqual(expect.objectContaining({ id: 'clear' }));
  expect(trip.score).toBeNull();
  expect(trip.route.destination.score).toBeNull();
});

it('keeps a confirmed advisory visible despite a failed second feed', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [{ hazard: 'TURB', icaoId: 'KDEN' }], 503);
  expect(brief.score).toBeNull();
  expect(brief.drivers).toContainEqual(expect.objectContaining({ title: 'SIGMET: Turbulence' }));
  expect(trip.score).toBeNull();
  expect(trip.route.enroute.score).toBeNull();
  expect(trip.knownDrivers).toContain('Turbulence advisory');
});

it('distinguishes a malformed advisory response from a successful empty list', async () => {
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, {});
  expect(brief.level).toBe('unavailable');
  expect(trip.score).toBeNull();
});

it('scores an advisory beyond the ten-row display limit', async () => {
  const airmets = [
    ...Array.from({ length: 10 }, () => area('IFR', -122)),
    area('TURB-HI', -105, 'SEV'),
  ];
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [], 200, airmets);
  expect(brief.level).toBe('watch');
  expect(brief.drivers).toContainEqual(expect.objectContaining({ title: 'AIRMET: Turbulence' }));
  expect(trip.route.enroute.hazards.turbulenceNearby).toBe(true);
});

it('keeps the display limit separate from route scoring', async () => {
  const areas = [...Array.from({ length: 10 }, () => area('ICE', -122)), area('TURB-HI', -105, 'UNKNOWN')];
  await scoreRoute(`${den}\n${jfk}`, [], 200, areas);
  const display = await fetchAviationAlertsFromNOAA();
  expect(display).toHaveLength(10);
  expect(display.every(alert => alert.type === 'AIRMET' && alert.hazard === 'Icing' && alert.validTo)).toBe(true);
  const response = await getBoard(new NextRequest('http://localhost/api/aviation/airport-misery'));
  const { airports } = await response.json();
  const denver = airports.find((row: { airport: { iata: string } }) => row.airport.iata === 'DEN');
  expect(denver.score.drivers.map((driver: { label: string }) => driver.label)).toEqual(['Turbulence advisory']);
});

it('rejects malformed rows without losing a valid hazard later in the same feed', async () => {
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [{}, null, { hazard: 'TURB', icaoId: 'KDEN' }]);
  expect(brief.level).toBe('unavailable');
  expect(brief.drivers).toContainEqual(expect.objectContaining({ title: 'SIGMET: Turbulence' }));
  expect(trip.score).toBeNull();
  expect(trip.knownDrivers).toContain('Turbulence advisory');
});

it('does not treat an empty advisory object as complete coverage', async () => {
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [], 200, [{}]);
  expect(brief.level).toBe('unavailable');
  expect(trip.score).toBeNull();
});

it('keeps low scores when both VFR observations and empty advisory lists are available', async () => {
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`);
  expect(brief).toMatchObject({ level: 'low', score: 0 });
  expect(trip.score).toMatchObject({ level: 'green', label: 'SMOOTH', score: 0 });
});

it('matches G-AIRMET areas along the route even when domestic SIGMETs are empty', async () => {
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [], 200, [
    area('TURB-LO'), area('ICE', -122), { hazard: 'FZLVL', geometryType: 'LINE' },
  ]);
  expect(brief.hazards).toEqual([expect.objectContaining({ type: 'AIRMET', hazard: 'Turbulence' })]);
  expect(trip.score).not.toBeNull();
  expect(trip.route.enroute.hazards).toMatchObject({ turbulenceNearby: true, icingNearby: false });
});

it('withholds scores for malformed coverage while retaining verified G-AIRMET hazards', async () => {
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [], 200, [
    { ...area('TURB-HI'), coords: null }, area('ICE'),
  ]);
  expect(brief.level).toBe('unavailable');
  expect(brief.drivers).toContainEqual(expect.objectContaining({ title: 'AIRMET: Icing' }));
  expect(trip.score).toBeNull();
  expect(trip.route.enroute.hazards.icingNearby).toBe(true);
});

it('keeps separate G-AIRMET polygons with the same NOAA tag distinct in the brief', async () => {
  const { brief } = await scoreRoute(`${den}\n${jfk}`, [], 200, [area('ICE'), area('ICE', -90)]);
  expect(brief.hazards).toHaveLength(2);
  expect(brief.hazards[0].id).not.toBe(brief.hazards[1].id);
  expect(brief.drivers[0].id).not.toBe(brief.drivers[1].id);
});

it('rejects partially numeric G-AIRMET coordinates', async () => {
  const invalid = area('ICE');
  invalid.coords[0].lat = '39 invalid';
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [], 200, [invalid]);
  expect(brief.score).toBeNull();
  expect(trip.score).toBeNull();
});

it('keeps a SIGMET visible ahead of moderate advisories when NOAA uses numeric severity', async () => {
  const { brief } = await scoreRoute(`${den}\n${jfk}`, [
    { hazard: 'CONVECTIVE', icaoId: 'KKCI', severity: 5, seriesId: '1C' },
  ], 200, Array.from({ length: 8 }, () => area('ICE')));
  expect(brief.hazards[0]).toMatchObject({ type: 'SIGMET', severity: 'severe' });
  expect(brief.drivers[0].title).toBe('SIGMET: Convective Activity');
});

it.each([
  { severity: {} },
  { severity: 'UNKNOWN' },
  { severity: null },
  { geometryType: 'LINE' },
  { forecastHour: 6 },
  { expireTime: 1 },
  { validTime: 'unknown' },
])('withholds scores for unusable graphical advisory metadata %j', async overrides => {
  const { brief, trip } = await scoreRoute(den + '\n' + jfk, [], 200, [{ ...area('ICE'), ...overrides }]);
  expect(brief.score).toBeNull();
  expect(brief.drivers).not.toContainEqual(expect.objectContaining({ id: 'clear' }));
  expect(trip.score).toBeNull();
});

it('allows a valid IFR area with no severity field', async () => {
  const { brief } = await scoreRoute(den + '\n' + jfk, [], 200, [{ ...area('IFR'), severity: null }]);
  expect(brief.score).not.toBeNull();
  expect(brief.hazards).toContainEqual(expect.objectContaining({ type: 'AIRMET' }));
});

it.each([['EXTRM', 'extreme'], ['MOD-SEV', 'severe']])(
  'scores the highest intensity in a %s turbulence advisory', async (rating, expected) => {
    const { brief } = await scoreRoute(den + '\n' + jfk, [], 200, [area('TURB-HI', -105, rating)]);
    expect(brief.hazards[0].severity).toBe(expected);
    expect(brief).toMatchObject({ level: 'watch', score: 35 });
  },
);

it('retains a valid icing area for display and trip warnings when intensity is unknown', async () => {
  const { brief, trip } = await scoreRoute(den + '\n' + jfk, [], 200, [area('ICE', -105, 'UNKNOWN')]);
  const icing = expect.objectContaining({ hazard: 'Icing', severity: 'unknown' });
  expect(brief.hazards).toEqual([icing]);
  expect(brief.score).toBeNull();
  expect(trip.score).toBeNull();
  expect(trip.route.enroute.hazards.icingNearby).toBe(true);
  expect(await fetchAviationAlertsFromNOAA()).toEqual([icing]);
});
