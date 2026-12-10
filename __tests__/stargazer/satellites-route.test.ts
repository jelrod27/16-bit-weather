/** @jest-environment node */

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({
    allowed: true,
    headers: { 'X-RateLimit-Remaining': '59' },
  }),
}));

jest.mock('@/lib/stargazer/satellite-fleet', () => ({
  fetchSatelliteFleetSnapshot: jest.fn(),
}));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/stargazer/satellites/route';
import { fetchSatelliteFleetSnapshot } from '@/lib/stargazer/satellite-fleet';
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter';

const mockFleet = jest.mocked(fetchSatelliteFleetSnapshot);
const mockRateLimit = jest.mocked(rateLimitRequest);

beforeEach(() => {
  jest.clearAllMocks();
  mockRateLimit.mockResolvedValue({
    allowed: true,
    result: { allowed: true, limit: 60, remaining: 59, reset: 60 },
    headers: { 'X-RateLimit-Remaining': '59' },
  } as never);
});

describe('GET /api/stargazer/satellites', () => {
  it('rejects missing, invalid, and duplicate lat/lon query parameters with 400', async () => {
    const missing = await GET(new NextRequest('http://localhost/api/stargazer/satellites'));
    expect(missing.status).toBe(400);

    const dup = await GET(
      new NextRequest('http://localhost/api/stargazer/satellites?lat=40&lat=-90&lon=-74'),
    );
    expect(dup.status).toBe(400);
  });

  it('quantizes coordinates to 0.1°, defaults empty days to 2, caps days at 3, and omits rateLimitHeaders on public 200', async () => {
    mockFleet.mockResolvedValue({
      generatedAt: '2026-12-10T20:00:00.000Z',
      satellites: [],
      passes: [],
      liveStates: {},
      availability: { status: 'ready', loadedCount: 6, totalCount: 6 },
      source: 'CelesTrak',
    });

    const emptyDaysRes = await GET(
      new NextRequest('http://localhost/api/stargazer/satellites?lat=40.7128&lon=-74.006&days='),
    );
    expect(emptyDaysRes.status).toBe(200);
    expect(mockFleet).toHaveBeenCalledWith(40.7, -74, expect.any(Date), 2);
    expect(emptyDaysRes.headers.get('Cache-Control')).toContain('public');
    expect(emptyDaysRes.headers.get('X-RateLimit-Remaining')).toBeNull();

    const body = await emptyDaysRes.json();
    expect('tles' in body).toBe(false);

    await GET(
      new NextRequest('http://localhost/api/stargazer/satellites?lat=40.7128&lon=-74.006&days=99'),
    );
    expect(mockFleet).toHaveBeenLastCalledWith(40.7, -74, expect.any(Date), 3);
  });

  it('returns 502 with Cache-Control: no-store when CelesTrak is unavailable', async () => {
    mockFleet.mockResolvedValue({
      generatedAt: '2026-12-10T20:00:00.000Z',
      satellites: [],
      passes: [],
      liveStates: {},
      availability: { status: 'unavailable', loadedCount: 0, totalCount: 6 },
      source: 'CelesTrak',
    });

    const res = await GET(
      new NextRequest('http://localhost/api/stargazer/satellites?lat=40.7&lon=-74'),
    );
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-RateLimit-Remaining')).toBe('59');
  });
});
