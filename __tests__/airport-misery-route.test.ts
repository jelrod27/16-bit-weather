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
    jest.mocked(fetchMetarsBulk).mockResolvedValue(new Map());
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

    // Advance past 5m TTL but within 10m staleMs; upstream throws -> serve stale cache
    jest.advanceTimersByTime(6 * 60_000);
    jest.mocked(fetchMetarsBulk).mockRejectedValueOnce(new Error('NOAA timeout'));

    const staleRes = await GET(req());
    expect(staleRes.status).toBe(200);
    expect(await staleRes.json()).toEqual(firstBody);
  });
});
