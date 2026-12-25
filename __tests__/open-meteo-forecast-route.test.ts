/**
 * Unit tests for Open-Meteo forecast API route
 */

// Mock Next.js modules before importing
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

// Mock the rate limiter
jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({
    allowed: true,
    headers: { 'X-RateLimit-Remaining': '99' },
  }),
}));

// Mock the open-meteo service
jest.mock('@/lib/open-meteo', () => ({
  fetchOpenMeteoForecast: jest.fn(),
}));

import { ProviderBusyError } from '@/lib/weather/open-meteo-backoff';
import { GET } from '@/app/api/open-meteo/forecast/route';
import { fetchOpenMeteoForecast } from '@/lib/open-meteo';
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter';
import { NextRequest } from 'next/server';

const mockedFetch = fetchOpenMeteoForecast as jest.MockedFunction<typeof fetchOpenMeteoForecast>;
const mockedRateLimit = rateLimitRequest as jest.MockedFunction<typeof rateLimitRequest>;

const readings = {
  current: { temperature_2m: 0 },
  hourly: { time: ['2026-01-01T00:00'] },
  daily: { time: ['2026-01-01'] },
};

describe('GET /api/open-meteo/forecast', () => {
  it('allows an explicit UTC forecast without accepting arbitrary timezone parameters', async () => {
    mockedFetch.mockResolvedValue({ ...readings, latitude: 40.71, longitude: -74 } as never);
    await GET(new NextRequest('http://localhost/api/open-meteo/forecast?lat=40.71&lon=-74&timezone=UTC'));
    expect(mockedFetch).toHaveBeenLastCalledWith(40.71, -74, expect.objectContaining({ timeZone: 'UTC' }));
    await GET(new NextRequest('http://localhost/api/open-meteo/forecast?lat=40.71&lon=-74&timezone=invalid'));
    expect(mockedFetch.mock.calls.at(-1)?.[2]?.timeZone).toBeUndefined();
  });
  it.each([['us', 'US', 37.66], ['US', 'US', 37.67], ['CA', undefined, 37.68], ['invalid', undefined, 37.69]] as const)('allows regional selection only for country_code=%s', async (country, expected, lat) => {
    mockedFetch.mockResolvedValueOnce({ ...readings, latitude: 37.66, longitude: -121.87 } as never);
    const res = await GET(new NextRequest(`http://localhost/api/open-meteo/forecast?lat=${lat}&lon=-121.87&country_code=${country}`));
    expect(res.status).toBe(200);
    expect(mockedFetch).toHaveBeenCalledWith(lat, -121.87, expect.objectContaining({ countryCode: expected }));
  });
  beforeEach(() => {
    jest.clearAllMocks();
    mockedRateLimit.mockResolvedValue({
      allowed: true,
      headers: { 'X-RateLimit-Remaining': '99' },
    } as any);
  });

  it('should return 400 when lat/lon are missing', async () => {
    const req = new NextRequest('http://localhost/api/open-meteo/forecast');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Missing required parameters: lat, lon');
  });

  it('should return forecast data for valid coordinates', async () => {
    const mockData = { ...readings, latitude: 40.71, longitude: -74.01, timezone: 'America/New_York' };
    mockedFetch.mockResolvedValueOnce(mockData as any);

    const req = new NextRequest('http://localhost/api/open-meteo/forecast?lat=40.71&lon=-74.01');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.latitude).toBe(40.71);
    expect(mockedFetch).toHaveBeenCalledWith(40.71, -74.01, {
      signal: expect.any(AbortSignal),
      forecastDays: 7,
      temperatureUnit: 'fahrenheit',
      windSpeedUnit: 'mph',
      precipitationUnit: 'inch',
    });
  });

  it('should return 400 for invalid coordinates', async () => {
    const req = new NextRequest('http://localhost/api/open-meteo/forecast?lat=abc&lon=def');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid coordinates provided');
  });

  it('should return 400 for out-of-range coordinates', async () => {
    const req = new NextRequest('http://localhost/api/open-meteo/forecast?lat=91&lon=0');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Coordinates out of valid range');
  });

  it('shares identical requests without mixing unit systems or refreshing the cache lifetime', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      const url = 'http://localhost/api/open-meteo/forecast?lat=47&lon=-122';
      mockedFetch.mockResolvedValue({ ...readings, latitude: 47, longitude: -122, timezone: 'UTC' } as never);
      await Promise.all([GET(new NextRequest(url)), GET(new NextRequest(url))]);
      clock.mockReturnValue(61_000);
      const hit = await GET(new NextRequest(url));
      expect(hit.headers).toMatchObject({ 'Cache-Control': 'public, max-age=840, s-maxage=840' });
      expect(mockedFetch).toHaveBeenCalledTimes(1);
      await GET(new NextRequest(url + '&temperature_unit=celsius'));
      await GET(new NextRequest(url + '&country_code=US'));
      expect(mockedFetch).toHaveBeenCalledTimes(3);
    } finally {
      clock.mockRestore();
    }
  });

  it('tells clients to back off on provider throttling and never caches that error', async () => {
    const req = new NextRequest('http://localhost/api/open-meteo/forecast?lat=30&lon=-90');
    mockedFetch.mockRejectedValueOnce(new Error('Open-Meteo Forecast API error 429: quota'));
    const busy = await GET(req);
    expect(busy.status).toBe(503);
    expect(busy.headers).toMatchObject({ 'Retry-After': '60', 'Cache-Control': 'no-store' });
    mockedFetch.mockResolvedValueOnce({ ...readings, timezone: 'UTC' } as never);
    expect((await GET(req)).status).toBe(200);
  });

  it('returns the remaining pause to the browser after a provider outage', async () => {
    mockedFetch.mockRejectedValueOnce(new ProviderBusyError(Date.now() + 15_000));
    const response = await GET(new NextRequest('http://localhost/api/open-meteo/forecast?lat=39&lon=-105'));
    expect(response.status).toBe(503);
    expect(response.headers).toMatchObject({ 'Retry-After': '15', 'Cache-Control': 'no-store' });
  });

  it('rejects incomplete provider results instead of showing invented zero readings', async () => {
    mockedFetch.mockResolvedValueOnce({ timezone: 'UTC' } as never);
    expect((await GET(new NextRequest('http://localhost/api/open-meteo/forecast?lat=42&lon=-88'))).status).toBe(502);
  });

  it('should return 502 when upstream service fails', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('Open-Meteo down'));

    const req = new NextRequest('http://localhost/api/open-meteo/forecast?lat=39&lon=-74.01');
    const res = await GET(req);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe('Weather service unavailable');
  });

  it('should clamp forecast days between 1 and 16', async () => {
    const mockData = { ...readings, latitude: 40.71, longitude: -74.01 };
    mockedFetch.mockResolvedValueOnce(mockData as any);

    const req = new NextRequest('http://localhost/api/open-meteo/forecast?lat=40.71&lon=-74.01&days=30');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(mockedFetch).toHaveBeenCalledWith(40.71, -74.01, {
      signal: expect.any(AbortSignal),
      forecastDays: 16,
      temperatureUnit: 'fahrenheit',
      windSpeedUnit: 'mph',
      precipitationUnit: 'inch',
    });
  });
});

it('keeps the weather response usable if optional Moon calculation fails', async () => {
  mockedFetch.mockResolvedValueOnce({ ...readings, latitude: 40, longitude: -74, timezone: 'invalid-zone' } as never)
  const res = await GET(new NextRequest('http://localhost/api/open-meteo/forecast?lat=40&lon=-74'))
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ ...readings, latitude: 40, moonPhase: null })
})
