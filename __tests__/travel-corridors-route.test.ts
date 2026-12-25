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

jest.mock('@/lib/services/travel-corridor-service', () => ({ ...jest.requireActual('@/lib/services/travel-corridor-service'), fetchWaypointDays: jest.fn() }));
import { ProviderBusyError } from '@/lib/weather/open-meteo-backoff';
import { fetchWaypointDays } from '@/lib/services/travel-corridor-service';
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
  jest.mocked(fetchWaypointDays).mockResolvedValue([]);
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

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-25T10:00:00Z'));
});
afterEach(() => { jest.useRealTimers(); });

it('shares three bounded batches across all day views and preserves sample ages', async () => {
  const provider = jest.mocked(fetchWaypointDays);
  provider.mockClear().mockImplementation(async (points, days) =>
    days.map(day => points.map(([lat]) => ({ ...sample, precipitation: day === 1 && lat > 40 ? 10 : 0 }))));
  const load = (day: number) => GET(new NextRequest('http://localhost/api/travel/corridors?day=' + day));
  const [first, second, third] = await Promise.all([load(0), load(1), load(2)]);
  const points = provider.mock.calls.flatMap(([batch]) => batch.map(String));
  expect(new Set(points).size).toBe(points.length);
  expect(provider.mock.calls.every(([batch]) => batch.length <= 80)).toBe(true);
  expect(provider).toHaveBeenCalledTimes(3);
  const current = await first.json();
  expect(current.corridors).toEqual((await third.json()).corridors);
  for (const corridor of (await second.json()).corridors) {
    expect(corridor.coverage.available).toBe(corridor.coverage.total);
    for (const point of corridor.segments) expect(point.score).toBe(point.lat > 40 ? 25 : 0);
  }
  jest.advanceTimersByTime(20 * 60_000);
  const hit = await load(1);
  expect(hit.headers).toMatchObject({ 'Cache-Control': 'public, s-maxage=600' });
  expect((await hit.json()).fetchedAt).toBe(current.fetchedAt);
  expect(provider).toHaveBeenCalledTimes(3);
  jest.advanceTimersByTime(35 * 60_000);
  expect((await load(2)).headers).toMatchObject({ 'Cache-Control': 'public, s-maxage=300' });
  expect(provider).toHaveBeenCalledTimes(6);
  jest.advanceTimersByTime(6 * 60_000);
  expect((await load(0)).headers).toMatchObject({ 'Cache-Control': 'public, s-maxage=1440' });
  expect(provider).toHaveBeenCalledTimes(6);
  jest.setSystemTime(new Date('2026-12-26T04:59:00Z'));
  await load(0);
  jest.advanceTimersByTime(2 * 60_000);
  await load(0);
  expect(provider).toHaveBeenCalledTimes(12);
});

it('keeps available samples, respects provider cooldown and never CDN-caches a partial map', async () => {
  jest.setSystemTime(new Date('2026-12-27T14:00:00Z'));
  const provider = jest.mocked(fetchWaypointDays);
  provider.mockClear().mockResolvedValueOnce(Array(3).fill(Array(80).fill(sample)))
    .mockRejectedValueOnce(new ProviderBusyError(Date.now() + 90_000, 429))
    .mockImplementation(async (points, days) => days.map(() => points.map(() => sample)));
  const load = () => GET(new NextRequest('http://localhost/api/travel/corridors?day=2'));
  const partial = await load();
  expect(partial.headers).toMatchObject({ 'Cache-Control': 'no-store', 'Retry-After': '90' });
  const body = await partial.json();
  expect(body.retryIn).toBe(90);
  expect(body.corridors[0].coverage.available).toBeGreaterThan(0);
  jest.advanceTimersByTime(89_000);
  await load();
  expect(provider).toHaveBeenCalledTimes(2);
  jest.advanceTimersByTime(1001);
  expect((await load()).headers).toMatchObject({ 'Cache-Control': expect.stringContaining('s-maxage') });
  expect(provider).toHaveBeenCalledTimes(4);
});

it('stops cold batches on timeout, shares the retry time with all days and fills every sample on recovery', async () => {
  jest.setSystemTime(new Date('2026-12-28T14:00:00Z'));
  const provider = jest.mocked(fetchWaypointDays);
  provider.mockClear().mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
    .mockImplementation(async (points, days) => days.map(() => points.map(() => sample)));
  const load = (day: number) => GET(new NextRequest('http://localhost/api/travel/corridors?day=' + day));
  for (const response of await Promise.all([0, 1, 2].map(load))) {
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store', 'Retry-After': '15' });
    expect((await response.json()).corridors[0].level).toBe('unknown');
  }
  jest.advanceTimersByTime(14_000);
  expect((await (await load(0)).json()).retryIn).toBe(1);
  expect(provider).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1_000);
  for (const response of await Promise.all([0, 1, 2].map(load))) {
    const data = await response.json();
    expect(data.retryIn).toBeUndefined();
    for (const corridor of data.corridors) expect(corridor.coverage.available).toBe(corridor.coverage.total);
  }
  expect(provider).toHaveBeenCalledTimes(4);
});
