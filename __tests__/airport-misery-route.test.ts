/** @jest-environment node */

jest.mock('@/lib/api/with-api-route', () => ({
  withApiRoute: (
    _request: unknown,
    handler: (ctx: { rateLimitHeaders: Record<string, string> }) => Promise<unknown>,
  ) => handler({ rateLimitHeaders: { 'X-RateLimit-Remaining': '99' } }),
}));
jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }));
jest.mock('@/lib/services/aviation-noaa-service', () => ({
  fetchMetarsBulk: jest.fn(),
  fetchAviationAlertsFromNOAA: jest.fn(),
}));

import { NextRequest } from 'next/server';
import type { MetarObservation } from '@/lib/aviation/metar';

function makeMetar(icao: string): MetarObservation {
  return {
    raw: `${icao} 091800Z 24012KT 10SM FEW050 20/10 A3002`,
    icao,
    observationTime: '2026-12-09T18:00:00.000Z',
    windSpeed: 12,
    visibility: 10,
    flightCategory: 'VFR',
    clouds: [{ cover: 'FEW', base: 5000 }],
  };
}

describe('GET /api/aviation/airport-misery', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('coalesces concurrent builds, caches within TTL, and serves stale data on upstream error', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-09T18:00:00Z') });
    const { fetchAviationAlertsFromNOAA, fetchMetarsBulk } = await import('@/lib/services/aviation-noaa-service');
    const { logRouteError } = await import('@/lib/error-utils');
    jest.mocked(fetchMetarsBulk).mockResolvedValue(new Map([['KATL', makeMetar('KATL')]]));
    jest.mocked(fetchAviationAlertsFromNOAA).mockResolvedValue([]);

    const { GET } = await import('@/app/api/aviation/airport-misery/route');
    const req = () => new NextRequest('https://www.16bitweather.co/api/aviation/airport-misery');

    const [first, second] = await Promise.all([GET(req()), GET(req())]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe(
      'public, max-age=60, s-maxage=600, stale-while-revalidate=300',
    );
    expect(fetchMetarsBulk).toHaveBeenCalledTimes(1);

    const firstBody = await first.json();
    const secondBody = await second.json();
    expect(firstBody.fetchedAt).toBe(secondBody.fetchedAt);
    const firstKatl = firstBody.airports.find((r: { airport: { icao: string } }) => r.airport.icao === 'KATL');
    expect(firstKatl?.isStale).toBe(false);

    // Advance past 5m TTL but within 10m staleMs; upstream throws -> log error and serve stale cache
    jest.advanceTimersByTime(6 * 60_000);
    jest.mocked(fetchMetarsBulk).mockRejectedValueOnce(new Error('NOAA timeout'));

    const staleRes = await GET(req());
    expect(staleRes.status).toBe(200);
    expect(logRouteError).toHaveBeenCalledWith('airport-misery', expect.any(Error));
    expect(await staleRes.json()).toEqual({
      ...firstBody,
      airports: firstBody.airports.map((row: Record<string, unknown>) => ({ ...row, isStale: true })),
    });
  });

  it('does not overwrite a cached board when fetchMetarsBulk resolves with an empty Map', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-12-09T18:00:00Z') });
    const { fetchAviationAlertsFromNOAA, fetchMetarsBulk } = await import('@/lib/services/aviation-noaa-service');
    const { logRouteError } = await import('@/lib/error-utils');
    jest.mocked(fetchMetarsBulk).mockResolvedValueOnce(
      new Map([
        ['KATL', makeMetar('KATL')],
        ['KORD', makeMetar('KORD')],
      ]),
    );
    jest.mocked(fetchAviationAlertsFromNOAA).mockResolvedValue([]);

    const { GET } = await import('@/app/api/aviation/airport-misery/route');
    const req = () => new NextRequest('https://www.16bitweather.co/api/aviation/airport-misery');

    const initialRes = await GET(req());
    expect(initialRes.status).toBe(200);
    const initialBody = await initialRes.json();
    const initialKatl = initialBody.airports.find((r: { airport: { icao: string } }) => r.airport.icao === 'KATL');
    expect(initialKatl?.isStale).toBe(false);
    expect(initialKatl?.metar).toBeDefined();

    // Advance past 5m TTL; fetchMetarsBulk times out internally and resolves with empty Map
    jest.advanceTimersByTime(6 * 60_000);
    jest.mocked(fetchMetarsBulk).mockResolvedValue(new Map());

    const staleRes = await GET(req());
    expect(staleRes.status).toBe(200);
    const staleBody = await staleRes.json();

    expect(staleBody.fetchedAt).toBe(initialBody.fetchedAt);
    expect(staleBody.airports.every((row: { isStale?: boolean }) => row.isStale === true)).toBe(true);
    const staleKatl = staleBody.airports.find((r: { airport: { icao: string } }) => r.airport.icao === 'KATL');
    expect(staleKatl?.metar).toEqual(initialKatl?.metar);
    expect(logRouteError).toHaveBeenCalledWith(
      'airport-misery',
      expect.objectContaining({ message: 'NOAA METAR bulk fetch returned no observations' }),
    );

    // Subsequent request within stale window still sees the preserved cached board (never overwritten)
    const secondStaleRes = await GET(req());
    expect(secondStaleRes.status).toBe(200);
    const secondStaleBody = await secondStaleRes.json();
    expect(secondStaleBody.fetchedAt).toBe(initialBody.fetchedAt);
    const secondStaleKatl = secondStaleBody.airports.find(
      (r: { airport: { icao: string } }) => r.airport.icao === 'KATL',
    );
    expect(secondStaleKatl?.metar).toEqual(initialKatl?.metar);
  });
});
