/** @jest-environment node */
import type { getCache } from '@vercel/functions';
import { airlineSchedule, canCheckSchedule } from '@/lib/services/airline-schedule';

jest.mock('@vercel/functions', () => ({ getCache: jest.fn() }));
const original = process.env;
const leg = {
  flight_status: 'active', flight: { icao: 'SWA2521' },
  departure: { icao: 'KLAX', scheduled: '2026-12-31T10:20:00-08:00' },
  arrival: { icao: 'KDAL', scheduled: '2026-12-31T15:15:00-06:00' },
};
const departure = '2026-12-31T18:46:00Z';

beforeEach(() => {
  process.env = { ...original, AVIATIONSTACK_API_KEY: 'test-only' };
  delete process.env.OAG_API_KEY;
  delete process.env.VERCEL_DEPLOYMENT_ID;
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
  const expected = { provider: 'aviationstack', departure: '2026-12-31T18:20:00.000Z', arrival: '2026-12-31T21:15:00.000Z' };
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
    provider: 'aviationstack', departure: '2026-03-08T07:55:00.000Z', arrival: '2026-03-08T10:40:00.000Z',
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
    provider: 'aviationstack', departure: '2026-12-31T19:20:00.000Z', arrival: '2027-01-01T02:15:00.000Z',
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

const oagLeg = {
  flightNumber: 675, carrier: { icao: 'AAL' }, flightType: 'Scheduled', serviceSuffix: '',
  departure: { airport: { icao: 'KPHX' }, date: { utc: '2026-12-31' }, time: { utc: '19:20' } },
  arrival: { airport: { icao: 'PHNL' }, date: { utc: '2027-01-01' }, time: { utc: '02:15' } },
};
const oagSchedule = {
  provider: 'oag', departure: '2026-12-31T19:20:00.000Z', arrival: '2027-01-01T02:15:00.000Z',
};

it('uses OAG alone and queries the full origin-local window across midnight in one request', async () => {
  delete process.env.AVIATIONSTACK_API_KEY;
  process.env.OAG_API_KEY = 'flight-info';
  process.env.OAG_CONNECTIONS_API_KEY = 'connections';
  const night = { ...oagLeg, flightNumber: 42,
    departure: { ...oagLeg.departure, date: { utc: '2027-01-01' }, time: { utc: '06:55' } },
    arrival: { ...oagLeg.arrival, time: { utc: '13:50' } },
  };
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ data: [night, night] }));
  expect(canCheckSchedule('AAL0042', 'ZZXY', 'PHNL')).toBe(false);
  expect(canCheckSchedule('AAL0000', 'KPHX', 'PHNL')).toBe(false);
  expect(canCheckSchedule('AAL0042', 'KPHX', 'PHNL')).toBe(true);
  const lookup = () => airlineSchedule('AAL0042', 'KPHX', 'PHNL', '2027-01-01T07:20:00Z');
  const expected = { provider: 'oag', departure: '2027-01-01T06:55:00.000Z', arrival: '2027-01-01T13:50:00.000Z' };
  expect(await Promise.all([lookup(), lookup()])).toEqual([expected, expected]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [input, init] = fetcher.mock.calls[0];
  const url = new URL(String(input));
  expect(url.origin + url.pathname).toBe('https://api.oag.com/flight-instances/');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    CarrierCode: 'AA', FlightNumber: '42', DepartureDateTime: '2026-12-31/2027-01-01',
    Codeshare: 'Operating', version: 'v2',
  });
  expect(new Headers(init?.headers).get('Subscription-Key')).toBe('flight-info');
  expect(url.href).not.toContain('flight-info');
});

it('shares only normalized timetable data with a cold worker, then expires it', async () => {
  process.env.OAG_API_KEY = 'private-key';
  process.env.VERCEL_DEPLOYMENT_ID = 'deployment-one';
  const shared = new Map<string, unknown>();
  const cache = { get: async (key: string) => shared.get(key),
    set: async (key: string, value: unknown) => { shared.set(key, value); } };
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
  const fetcher = jest.spyOn(global, 'fetch').mockImplementation(async () =>
    Response.json({ data: [{ ...oagLeg, statusKey: 'irrelevant-field' }] }));
  async function lookup() {
    let schedule;
    await jest.isolateModulesAsync(async () => {
      const vercel = await import('@vercel/functions');
      jest.mocked(vercel.getCache).mockReturnValue(cache as ReturnType<typeof getCache>);
      const cold = await import('@/lib/services/airline-schedule');
      schedule = await cold.airlineSchedule('AAL675', 'KPHX', 'PHNL', '2026-12-31T19:44:00Z');
    });
    return schedule;
  }
  expect(await lookup()).toEqual(oagSchedule);
  expect(shared.size).toBe(1);
  expect(JSON.stringify([...shared])).not.toMatch(/private-key|irrelevant-field|test-only/);
  expect(await lookup()).toEqual(oagSchedule);
  expect(fetcher).toHaveBeenCalledTimes(1);
  now.mockReturnValue(1001 + 6 * 3600_000);
  expect(await lookup()).toEqual(oagSchedule);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each([
  ['rate limit', 800, null], ['empty result', 801, []], ['invalid time', 802, [{ ...oagLeg, arrival: {} }]],
  ['different flight', 803, [oagLeg]], ['ambiguous times', 804, [oagLeg, { ...oagLeg, arrival: {
    ...oagLeg.arrival, time: { utc: '03:00' },
  } }]],
] as const)('uses a cached Aviationstack fallback on OAG %s', async (reason, number, data) => {
  process.env.OAG_API_KEY = 'oag-only';
  const call = 'AAL' + number;
  const rows = data?.map(item => reason === 'different flight' ? item : { ...item, flightNumber: number });
  const fetcher = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(rows ? Response.json({ data: rows }) : new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ data: [{
      flight_status: 'active', flight: { icao: call },
      departure: { icao: 'KPHX', scheduled: oagSchedule.departure },
      arrival: { icao: 'PHNL', scheduled: oagSchedule.arrival },
    }] }));
  const lookup = () => airlineSchedule(call, 'KPHX', 'PHNL', '2026-12-31T19:44:00Z');
  expect(await lookup()).toEqual({ ...oagSchedule, provider: 'aviationstack' });
  expect(await lookup()).toEqual({ ...oagSchedule, provider: 'aviationstack' });
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(['api.oag.com', 'api.apilayer.net']);
});

it('reserves fallback time when OAG times out and resumes OAG after the cooldown', async () => {
  process.env.OAG_API_KEY = 'oag-only';
  const now = jest.spyOn(Date, 'now').mockReturnValue(0);
  const timeout = jest.spyOn(AbortSignal, 'timeout');
  const fetcher = jest.spyOn(global, 'fetch')
    .mockImplementationOnce(async () => {
      now.mockReturnValue(1500);
      throw new DOMException('Timeout', 'TimeoutError');
    })
    .mockResolvedValueOnce(Response.json({ data: [{
      flight_status: 'active', flight: { icao: 'AAL878' },
      departure: { icao: 'KPHX', scheduled: oagSchedule.departure },
      arrival: { icao: 'PHNL', scheduled: oagSchedule.arrival },
    }] }))
    .mockResolvedValueOnce(Response.json({ data: [{ ...oagLeg, flightNumber: 878 }] }));
  const lookup = () => airlineSchedule('AAL878', 'KPHX', 'PHNL', '2026-12-31T19:44:00Z');
  expect((await lookup())?.provider).toBe('aviationstack');
  expect(timeout.mock.calls).toEqual([[1500], [1000]]);
  now.mockReturnValue(12_000);
  expect(await lookup()).toEqual(oagSchedule);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it('checks the airports and time again on warm hits and isolates successive service dates', async () => {
  process.env.OAG_API_KEY = 'flight-info';
  delete process.env.AVIATIONSTACK_API_KEY;
  const fetcher = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ data: [{ ...oagLeg, flightNumber: 909 }] }))
    .mockResolvedValueOnce(Response.json({ data: [] }));
  const lookup = (date: string, airport = 'PHNL') => airlineSchedule('AAL909', 'KPHX', airport, date);
  expect(await lookup('2026-12-31T19:44:00Z')).toEqual(oagSchedule);
  expect(await lookup('2026-12-31T19:44:00Z', 'KLAX')).toBeUndefined();
  expect(await lookup('2026-12-31T17:00:00Z')).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(await lookup('2027-01-01T19:44:00Z')).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
