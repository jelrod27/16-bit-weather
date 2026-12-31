/** @jest-environment node */
import { airlineSchedule } from '@/lib/services/airline-schedule';

const original = process.env;
const leg = {
  flight_status: 'active', flight: { icao: 'SWA2521' },
  departure: { icao: 'KLAX', scheduled: '2026-12-31T10:20:00-08:00' },
  arrival: { icao: 'KDAL', scheduled: '2026-12-31T15:15:00-06:00' },
};
const departure = '2026-12-31T18:46:00Z';

beforeEach(() => {
  process.env = { ...original, AVIATIONSTACK_API_KEY: 'test-only' };
});
afterEach(() => {
  process.env = original;
  jest.restoreAllMocks();
});

it('matches the operating number, both airports and trip, and shares requests across callers', async () => {
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [
    null, { ...leg, departure: { ...leg.departure, icao: 'KSFO' } },
    { ...leg, arrival: { ...leg.arrival, icao: 'KDFW' } }, { ...leg, flight: { icao: 'SWA2522' } },
    { ...leg, departure: { icao: 'KLAX', scheduled: '2027-01-01T18:20:00Z' },
      arrival: { icao: 'KDAL', scheduled: '2027-01-01T21:15:00Z' } }, leg,
  ] }));
  const lookup = () => airlineSchedule('SWA2521', 'KLAX', 'KDAL', departure);
  const expected = { departure: '2026-12-31T18:20:00.000Z', arrival: '2026-12-31T21:15:00.000Z' };
  expect(await Promise.all([lookup(), lookup()])).toEqual([expected, expected]);
  expect(await airlineSchedule('SWA2521', 'KSFO', 'KDFW', departure)).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
  const url = new URL(String(fetcher.mock.calls[0][0]));
  expect(url.origin + url.pathname).toBe('https://api.apilayer.net/aviationstack/v1/flights');
  expect(url.searchParams.get('flight_icao')).toBe('SWA2521');
  expect(url.searchParams.get('access_key')).toBe('test-only');
  expect(url.searchParams.has('flight_date')).toBe(false);
});

it('ignores two plausible departures on the same route', async () => {
  const row = { ...leg, flight: { icao: 'SWA45' } };
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [
    row, { ...row, departure: { icao: 'KLAX', scheduled: '2026-12-31T18:40:00Z' } },
  ] }));
  expect(await airlineSchedule('SWA45', 'KLAX', 'KDAL', departure)).toBeUndefined();
});

it('rejects cancelled, stale or incomplete flights and never uses an estimate as the schedule', async () => {
  const row = { ...leg, flight: { icao: 'SWA3' } };
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [
    { ...row, flight_status: 'cancelled' }, { ...row, flight_status: 'landed' },
    { ...row, departure: { icao: 'KLAX', scheduled: '2026-12-31T10:30:00' } },
    { ...row, arrival: { icao: 'KDAL', scheduled: null, estimated: leg.arrival.scheduled } },
  ] }));
  expect(await airlineSchedule('SWA3', 'KLAX', 'KDAL', departure)).toBeUndefined();
});

it('permits delays across midnight and DST changes with explicit offsets', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [{
    flight_status: 'scheduled', flight: { icao: 'SWA4' },
    departure: { icao: 'KLAX', scheduled: '2026-03-07T23:55:00-08:00' },
    arrival: { icao: 'KDAL', scheduled: '2026-03-08T05:40:00-05:00' },
  }] }));
  expect(await airlineSchedule('SWA4', 'KLAX', 'KDAL', '2026-03-08T08:20Z')).toEqual({
    departure: '2026-03-08T07:55:00.000Z', arrival: '2026-03-08T10:40:00.000Z',
  });
});

it('skips requests without a key, recognized airline or known ICAO pair', async () => {
  const fetcher = jest.spyOn(global, 'fetch');
  await airlineSchedule('SWA50A', 'KLAX', 'KDAL', departure);
  await airlineSchedule('N1234', 'KLAX', 'KDAL', departure);
  await airlineSchedule('SWA50', null, 'KDAL', departure);
  await airlineSchedule('SWA50', 'ZZZZ', 'KDAL', departure);
  delete process.env.AVIATIONSTACK_API_KEY;
  await airlineSchedule('SWA50', 'KLAX', 'KDAL', departure);
  expect(fetcher).not.toHaveBeenCalled();
});

it('converts APILayer local clocks tagged +00:00 independently and accepts identical repeats', async () => {
  const row = {
    flight_status: 'active', flight: { icao: 'AAL675' },
    departure: { icao: 'KPHX', timezone: 'America/Phoenix', scheduled: '2026-12-31T12:20:00+00:00' },
    arrival: { icao: 'PHNL', timezone: 'Pacific/Honolulu', scheduled: '2026-12-31T16:15:00+00:00' },
  };
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [row, row] }));
  expect(await airlineSchedule('AAL675', 'KPHX', 'PHNL', '2026-12-31T19:44:00Z')).toEqual({
    departure: '2026-12-31T19:20:00.000Z', arrival: '2027-01-01T02:15:00.000Z',
  });
});

it.each([
  ['SWA10', '2026-03-08T02:30:00', '2026-03-08T10:30Z'],
  ['SWA11', '2026-11-01T01:30:00', '2026-11-01T09:30Z'],
])('rejects a skipped or repeated airport clock hour for %s', async (icao, wall, start) => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [{
    flight_status: 'active', flight: { icao },
    departure: { icao: 'KLAX', timezone: 'America/Los_Angeles', scheduled: wall + '+00:00' },
    arrival: { icao: 'KDAL', timezone: 'America/Chicago', scheduled: wall.slice(0, 10) + 'T09:00:00+00:00' },
  }] }));
  expect(await airlineSchedule(icao, 'KLAX', 'KDAL', start)).toBeUndefined();
});

it('briefly backs off after a failed provider request without caching a miss for an hour', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
  const fetcher = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ data: [{ ...leg, flight: { icao: 'SWA44' } }] }));
  const check = () => airlineSchedule('SWA44', 'KLAX', 'KDAL', departure);
  expect(await check()).toBeUndefined();
  expect(await check()).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
  now.mockReturnValue(31_000);
  expect(await check()).toBeDefined();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
