/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET as getBrief } from '@/app/api/aviation/flight-brief/route';
import { GET as getTrip } from '@/app/api/travel/trip-score/route';
import { fetchAviationAlertsFromNOAA } from '@/lib/services/aviation-noaa-service';

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}));
jest.mock('@/lib/error-utils', () => ({ captureError: jest.fn(), logRouteError: jest.fn() }));

const den = 'KDEN 011200Z 18008KT 10SM SCT050 21/12 A2992';
const jfk = 'KJFK 011200Z 18008KT 10SM SCT050 21/12 A2992';

async function scoreRoute(metars: string, sigmets: unknown = [], airmetStatus = 200, airmets: unknown = []) {
  jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
    if (String(url).includes('/metar?')) return new Response(metars);
    if (String(url).includes('type=sigmet')) return Response.json(sigmets);
    return Response.json(airmets, { status: airmetStatus });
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
    ...Array.from({ length: 10 }, () => ({ hazard: 'IFR', icaoId: 'KSEA', severity: 'MOD' })),
    { hazard: 'TURB', icaoId: 'KDEN', severity: 'SEV' },
  ];
  const { brief, trip } = await scoreRoute(`${den}\n${jfk}`, [], 200, airmets);
  expect(brief.level).toBe('watch');
  expect(brief.drivers).toContainEqual(expect.objectContaining({ title: 'AIRMET: Turbulence' }));
  expect(trip.route.enroute.hazards.turbulenceNearby).toBe(true);
  const display = await fetchAviationAlertsFromNOAA();
  expect(display).toHaveLength(10);
  expect(display.every(alert => alert.region === 'KSEA')).toBe(true);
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
