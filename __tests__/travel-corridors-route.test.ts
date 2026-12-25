/**
 * Unit tests for Travel Corridors API Route
 */

jest.mock('next/server', () => ({
  NextRequest: class MockNextRequest {
    url: string;
    headers: Map<string, string>;
    nextUrl: { searchParams: URLSearchParams };
    constructor(url: string) {
      this.url = url;
      this.headers = new Map();
      this.nextUrl = { searchParams: new URLSearchParams(new URL(url).search) };
    }
  },
  NextResponse: {
    json: jest.fn((body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status || 200,
      headers: init?.headers || {},
      json: async () => body,
    })),
  },
}));

jest.mock('@/lib/services/travel-corridor-service', () => ({ ...jest.requireActual('@/lib/services/travel-corridor-service'), fetchWeatherForWaypoints: jest.fn() }));
import { fetchWeatherForWaypoints, WaypointRateLimitError } from '@/lib/services/travel-corridor-service';
import { GET } from '@/app/api/travel/corridors/route';
import { NextRequest } from 'next/server';

describe('Travel Corridors API Route', () => {
  it('should export a GET handler', async () => {
    const mod = await import('@/app/api/travel/corridors/route');
    expect(typeof mod.GET).toBe('function');
  });

  it('should return 400 for invalid day param', async () => {
    const req = new NextRequest('http://localhost:3000/api/travel/corridors?day=5');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });
});


it('returns unknown coverage instead of clear conditions for missing corridor samples', async () => {
  jest.mocked(fetchWeatherForWaypoints).mockResolvedValue([]);
  const response = await GET(new NextRequest('http://localhost/api/travel/corridors?day=0'));
  const body = await response.json();
  expect(body.corridors.length).toBeGreaterThan(0);
  expect(body.corridors[0]).toMatchObject({ score: -1, level: 'unknown', hazard: 'Data unavailable', worstPoint: null, coverage: { available: 0 } });
  expect(body.worstCorridors).toHaveLength(5);
});

const sample = {
  precipitation: 0, snowfall: 0, windGusts: 0, visibility: 10000,
  freezingLevel: 3000, sampledAt: null, timeZone: null,
};

it('shares bounded batches and maps repeated coordinates back to their original segments', async () => {
  const provider = jest.mocked(fetchWeatherForWaypoints);
  provider.mockClear().mockImplementation(async points =>
    points.map(([lat]) => ({ ...sample, precipitation: lat > 40 ? 10 : 0 })));
  const load = () => GET(new NextRequest('http://localhost/api/travel/corridors?day=1'));
  const [first, second] = await Promise.all([load(), load()]);
  const points = provider.mock.calls.flatMap(([batch]) => batch.map(String));
  expect(new Set(points).size).toBe(points.length);
  expect(provider.mock.calls.every(([batch]) => batch.length <= 80)).toBe(true);
  expect(provider).toHaveBeenCalledTimes(Math.ceil(points.length / 80));
  expect(first.headers).toMatchObject({ 'Cache-Control': expect.stringContaining('s-maxage') });
  for (const corridor of (await second.json()).corridors) {
    expect(corridor.coverage.available).toBe(corridor.coverage.total);
    for (const point of corridor.segments) expect(point.score).toBe(point.lat > 40 ? 25 : 0);
  }
});

it('keeps available samples, respects provider cooldown and never CDN-caches a partial map', async () => {
  jest.useFakeTimers();
  try {
    const provider = jest.mocked(fetchWeatherForWaypoints);
    provider.mockClear().mockResolvedValueOnce(Array(80).fill(sample))
      .mockRejectedValueOnce(new WaypointRateLimitError('90'))
      .mockImplementation(async points => points.map(() => sample));
    const load = () => GET(new NextRequest('http://localhost/api/travel/corridors?day=2'));
    const partial = await load();
    expect(partial.headers).toMatchObject({ 'Cache-Control': 'no-store' });
    const body = await partial.json();
    expect(body.corridors[0].coverage.available).toBeGreaterThan(0);
    jest.advanceTimersByTime(89_000);
    await load();
    expect(provider).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(1001);
    expect((await load()).headers).toMatchObject({ 'Cache-Control': expect.stringContaining('s-maxage') });
    expect(provider).toHaveBeenCalledTimes(4);
  } finally {
    jest.useRealTimers();
  }
});
