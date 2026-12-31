/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/aviation/flight-lookup/route';
import { lookupFiledRoute } from '@/lib/services/filed-route';
import { mayShowSchedule } from '@/lib/aviation/aircraft-privacy';
import {
  parseFlightNumber,
  lookupFlight,
  fetchLivePosition,
  _resetCacheForTests,
} from '@/lib/services/flight-lookup-service';

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}));
jest.mock('@/lib/aviation/aircraft-privacy', () => ({
  mayShowSchedule: jest.fn(), mayShowFiling: async () => true,
}));

afterEach(() => { jest.restoreAllMocks(); });

// Avoid dotenv side effects from real env in CI.
const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  _resetCacheForTests();
  jest.mocked(mayShowSchedule).mockResolvedValue(true);
  process.env = { ...ORIGINAL_ENV };
  delete process.env.OAG_API_KEY;
  delete process.env.AVIATIONSTACK_API_KEY;
  delete process.env.FREEFLIGHTMAP_API_KEY;
  delete process.env.OPENSKY_USERNAME;
  delete process.env.OPENSKY_PASSWORD;
});

afterAll(() => {
  process.env = ORIGINAL_ENV;
});

describe('parseFlightNumber', () => {
  test('extracts airline + number from compact form', () => {
    expect(parseFlightNumber('AA123')).toEqual({
      airlineCode: 'AA',
      flightNum: '123',
    });
  });

  test('handles spaces and lowercase', () => {
    expect(parseFlightNumber('aa 123')).toEqual({
      airlineCode: 'AA',
      flightNum: '123',
    });
  });

  test('rejects malformed input', () => {
    expect(parseFlightNumber('NOT_A_FLIGHT')).toBeNull();
    expect(parseFlightNumber('A123')).toBeNull();
    expect(parseFlightNumber('AAA123')).toBeNull();
    expect(parseFlightNumber('AA')).toBeNull();
    expect(parseFlightNumber('AA12345')).toBeNull();
  });
});

describe('lookupFlight - input validation', () => {
  test('returns INVALID_FLIGHT_NUMBER for malformed input', async () => {
    const out = await lookupFlight('garbage');
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error.code).toBe('INVALID_FLIGHT_NUMBER');
    }
  });

  test('returns UNKNOWN_AIRLINE when airline code is unrecognized', async () => {
    const out = await lookupFlight('ZZ123');
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error.code).toBe('UNKNOWN_AIRLINE');
    }
  });
});

describe('fetchLivePosition (OpenSky)', () => {
  // jsdom's Response polyfill mishandles our payloads; use a plain mock with
  // the fields the service actually reads (ok, json()).
  function mockResponse(body: unknown, status = 200) {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    };
  }

  test('parses a matching state vector into a LivePosition', async () => {
    const fetchImpl = jest.fn(async () =>
      mockResponse({
        time: 1_700_000_000,
        states: [
          [
            'a1b2c3', // icao24
            'AAL123  ', // callsign (padded)
            'United States',
            1_700_000_000,
            1_700_000_000,
            -73.7781, // lon
            40.6413, // lat
            10000, // baro_altitude (meters)
            false, // on_ground
            250, // velocity m/s
            90, // heading
            0,
            null,
            10500, // geo_altitude (meters)
          ],
        ],
      }),
    );

    const pos = await fetchLivePosition(
      'AAL',
      '123',
      fetchImpl as unknown as typeof fetch,
    );

    expect(pos).not.toBeNull();
    expect(pos?.lat).toBeCloseTo(40.6413);
    expect(pos?.lon).toBeCloseTo(-73.7781);
    // 10500 m * 3.28084 ft/m ≈ 34449 ft
    expect(pos?.altitudeFt).toBeGreaterThan(34000);
    expect(pos?.altitudeFt).toBeLessThan(35000);
    // 250 m/s * 1.94384 ≈ 486 kt
    expect(pos?.velocityKt).toBeGreaterThan(480);
    expect(pos?.onGround).toBe(false);
  });

  test('returns null when no callsign matches', async () => {
    const fetchImpl = jest.fn(async () =>
      mockResponse({
        time: 1_700_000_000,
        states: [
          [
            'aaaaaa',
            'OTHER789',
            'US',
            1,
            1,
            0,
            0,
            0,
            false,
            0,
            0,
            0,
            null,
            0,
          ],
        ],
      }),
    );

    const pos = await fetchLivePosition(
      'AAL',
      '123',
      fetchImpl as unknown as typeof fetch,
    );
    expect(pos).toBeNull();
  });

  test('returns null and does not throw on HTTP failure', async () => {
    const fetchImpl = jest.fn(async () => mockResponse('nope', 503));
    const pos = await fetchLivePosition(
      'AAL',
      '123',
      fetchImpl as unknown as typeof fetch,
    );
    expect(pos).toBeNull();
  });
});

const search = (flight = 'AA123') =>
  GET(new NextRequest('http://localhost/api/aviation/flight-lookup?flight=' + flight));
const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const current = {
  basis: 'filed', departure: 'KDEN', destination: 'KCLT', route: 'KDEN..KCLT',
  departed: time(-20), estimatedArrival: time(90),
};
const upcoming = {
  callsign: 'AAL123', departure: 'KJFK', destination: 'KBTV',
  estimatedDeparture: time(30), estimatedArrival: time(95), state: 'upcoming',
};

test('missing key is explicit and demo routes require opt-in', async () => {
  const upstream = jest.spyOn(global, 'fetch');
  expect((await search()).status).toBe(503);
  const result = await search('AA123&mock=1');
  expect(await result.json()).toMatchObject({
    success: true, data: { source: 'mock', mock: true, departure: { iata: 'LAX' }, arrival: { iata: 'JFK' } },
  });
  expect(upstream).not.toHaveBeenCalled();
});

describe('FreeFlightMap schedule lookup', () => {
  beforeEach(() => { process.env.FREEFLIGHTMAP_API_KEY = 'private-test-key'; });

  test.each([['B6100', 'JBU100'], ['F9123', 'FFT123'], ['G4012', 'AAY12'], ['ual 42', 'UAL42']])(
    'maps %s to operating callsign %s', async (input, callsign) => {
      const fetcher = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ callsign, current }));
      const result = await search(encodeURIComponent(input));
      expect(result.status).toBe(200);
      expect(fetcher).toHaveBeenCalledWith('https://api.freeflightmap.com/v1/routes/' + callsign,
        expect.objectContaining({ headers: expect.objectContaining({ 'X-API-Key': 'private-test-key' }) }));
    },
  );

  test('prefers active plans, shares the route request, and keeps demo and privacy checks independent', async () => {
    const upstream = jest.spyOn(global, 'fetch').mockImplementation(async () =>
      Response.json({ callsign: 'AAL123', current, upcoming: [upcoming] }));
    const response = await search();
    expect(response.headers.get('X-Flight-Source')).toBe('freeflightmap');
    const body = await response.json();
    expect(body).toMatchObject({ success: true, data: {
      departure: { icao: 'KDEN' }, arrival: { icao: 'KCLT' }, status: 'active',
      departed: current.departed, estimatedArrival: current.estimatedArrival, mock: false,
      departureTimeZone: 'America/Denver', arrivalTimeZone: 'America/New_York',
    } });
    expect(JSON.stringify(body)).not.toContain('private-test-key');
    expect((await search('AA123&mock=1')).headers.get('X-Flight-Source')).toBe('mock');
    expect((await lookupFiledRoute('AAL123')).origin).toBe('KDEN');
    jest.mocked(mayShowSchedule).mockResolvedValueOnce(false);
    expect((await search()).status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);
    await lookupFlight('AA123', { bypassCache: true });
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  test('returns a late filing without waiting for the optional schedule', async () => {
    process.env.AVIATIONSTACK_API_KEY = 'schedule-only';
    const start = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(start);
    const fetcher = jest.spyOn(global, 'fetch').mockImplementationOnce(async () => {
      now.mockReturnValue(start + 14_000);
      return Response.json({ callsign: 'AAL111', current });
    }).mockResolvedValueOnce(Response.json({ data: [] }));
    const result = await (await search('AA111')).json();
    expect(result.data.departed).toBe(current.departed);
    expect(result.data.schedule).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('keeps estimates on a schedule outage and never queries for a withheld flight', async () => {
    process.env.AVIATIONSTACK_API_KEY = 'schedule-only';
    const fetcher = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ callsign: 'AAL123', upcoming: [upcoming] }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    jest.mocked(mayShowSchedule).mockResolvedValueOnce(false);
    expect((await search()).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    const result = await (await search()).json();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.data.estimatedArrival).toBe(upcoming.estimatedArrival);
    expect(result.data.schedule).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('schedule-only');
  });

  test('selects the earliest valid upcoming plan and resolves non-hub airports through NASR', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({
      callsign: 'AAL123', current: { ...current, basis: 'recorded' },
      upcoming: [
        { ...upcoming, estimatedDeparture: time(60) }, { ...upcoming, estimatedDeparture: 'bad' },
        { ...upcoming, estimatedDeparture: time(10), callsign: 'AAL124' }, upcoming,
      ],
    }));
    const response = await search();
    expect(await response.json()).toMatchObject({ data: {
      status: 'scheduled', estimatedDeparture: upcoming.estimatedDeparture, estimatedArrival: upcoming.estimatedArrival,
      departureTimeZone: 'America/New_York', arrivalTimeZone: 'America/New_York',
      departure: { iata: 'JFK' }, arrival: { icao: 'KBTV', lat: expect.any(Number), city: expect.stringMatching(/BURLINGTON/i) },
    } });
  });

  test('keeps a due departure unconfirmed and rechecks expiry on cache hits', async () => {
    const upstream = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({
      callsign: 'AAL123', upcoming: [{ ...upcoming, state: 'due', estimatedDeparture: time(-10), estimatedArrival: time(1) }],
    }));
    expect(await (await search()).json()).toMatchObject({ data: { status: 'due' } });
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
    expect((await search()).status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  test.each([
    { latest: current, usual: [current] },
    { current: { ...current, estimatedArrival: time(-1) } },
    { current: { ...current, destination: 'EGLL' } },
    { current, callsign: 'AAL999' },
    { upcoming: [{ ...upcoming, estimatedArrival: time(-10) }] },
  ])('never fabricates a schedule for absent or unusable plans %#', async plan => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ callsign: 'AAL123', ...plan }));
    const response = await search();
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ success: false, errorCode: 'FLIGHT_NOT_FOUND' });
  });

  test.each([[401, 502], [429, 429], [500, 502]])('handles upstream %i without leaking details', async (code, status) => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('private-test-key', { status: code }));
    const response = await search();
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain('private-test-key');
  });
});
