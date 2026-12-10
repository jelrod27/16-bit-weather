/** @jest-environment node */

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({
    allowed: true,
    headers: { 'X-RateLimit-Remaining': '59' },
  }),
}));

jest.mock('@/lib/space-weather/kp', () => ({
  KP_FORECAST_URL: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json',
  fetchKpObservations: jest.fn(),
}));

jest.mock('@/lib/services/swpc-proxy', () => ({
  fetchSwpcJson: jest.fn(),
}));

jest.mock('@/lib/services/swpc-solar-wind', () => ({
  loadParsedRtswSolarWind: jest.fn(),
}));

import { NextRequest } from 'next/server';
import { GET } from '@/app/api/stargazer/aurora-window/route';
import { fetchKpObservations } from '@/lib/space-weather/kp';
import { fetchSwpcJson } from '@/lib/services/swpc-proxy';
import { loadParsedRtswSolarWind } from '@/lib/services/swpc-solar-wind';

const mockKpObs = jest.mocked(fetchKpObservations);
const mockSwpcJson = jest.mocked(fetchSwpcJson);
const mockSolarWind = jest.mocked(loadParsedRtswSolarWind);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(new Date('2026-12-10T21:00:00Z'));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('GET /api/stargazer/aurora-window', () => {
  it('rejects duplicate or malformed lat/lon parameters with 400', async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/stargazer/aurora-window?lat=40&lat=50&lon=-74'),
    );
    expect(res.status).toBe(400);
  });

  it('never fabricates southwardBoost when IMF Bz is null and excludes ended 3h Kp blocks', async () => {
    mockKpObs.mockResolvedValue({
      current: { timeTag: '2026-12-10T21:00:00.000Z', kp: 4.3 },
      recent: [],
    });
    mockSwpcJson.mockResolvedValue([
      ['time_tag', 'kp'],
      // Exactly 3h before now -> ended at 21:00, must be excluded by strict `>`
      ['2026-12-10 18:00:00', '7.0'],
      // Current/upcoming block -> included
      ['2026-12-10 21:00:00', '5.0'],
    ] as never);
    mockSolarWind.mockResolvedValue({
      available: true,
      trend: 'stable',
      recent: [],
      current: {
        timeTag: '2026-12-10T20:58:00.000Z',
        speed: 620,
        density: 8,
        temperature: 100000,
        bz: null,
        bt: null,
        bx: null,
        by: null,
      },
    } as never);

    const res = await GET(
      new NextRequest('http://localhost/api/stargazer/aurora-window?lat=64.84&lon=-147.72'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('public');
    expect(res.headers.get('X-RateLimit-Remaining')).toBeNull();

    const body = await res.json();
    expect(body.solarWind.bzNt).toBeNull();
    expect(body.solarWind.southwardBoost).toBe(false);
    expect(body.kp.forecastBlocks).toHaveLength(1);
    expect(body.kp.forecastBlocks[0].kp).toBe(5);
  });

  it('marks unavailable outages with Cache-Control: no-store so retries are never edge-cached', async () => {
    mockKpObs.mockRejectedValue(new Error('SWPC down'));
    mockSwpcJson.mockRejectedValue(new Error('SWPC forecast down'));
    mockSolarWind.mockRejectedValue(new Error('RTSW down'));

    const res = await GET(
      new NextRequest('http://localhost/api/stargazer/aurora-window?lat=64.84&lon=-147.72'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.availability).toBe('unavailable');
    expect(body.kp.current).toBeNull();
  });
});
