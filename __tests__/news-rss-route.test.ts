jest.mock('next/server', () => ({
  NextRequest: class MockNextRequest {
    url: string
    nextUrl: { searchParams: URLSearchParams }

    constructor(url: string) {
      this.url = url
      this.nextUrl = { searchParams: new URLSearchParams(new URL(url).search) }
    }
  },
  NextResponse: {
    json: jest.fn((body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status || 200,
      headers: init?.headers || {},
      json: async () => body,
    })),
  },
}))

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({
    allowed: true,
    headers: { 'X-RateLimit-Remaining': '99' },
  }),
}))

jest.mock('@/lib/services/rss/rssAggregator', () => ({
  browseFeeds: jest.fn().mockResolvedValue({ sections: [], sources: [], activeIds: [], lastUpdated: '2026-10-11T00:00:00Z' }),
  aggregateFeeds: jest.fn().mockResolvedValue({
    items: [],
    happeningNow: [],
    featured: null,
    sources: [{ id: 'nws-alerts', state: 'unavailable' }],
    delayedItems: [],
    stats: {},
    lastUpdated: new Date('2026-07-18T00:00:00.000Z'),
  }),
  getCategoryConfig: jest.fn().mockReturnValue([]),
  cacheControlForCategories: jest.fn().mockReturnValue('no-store'),
}))

import { GET } from '@/app/api/news/rss/route'
import { rateLimitRequest } from '@/lib/services/weather-rate-limiter'
import { aggregateFeeds, browseFeeds } from '@/lib/services/rss/rssAggregator'
import { NextRequest } from 'next/server'

const mockedRateLimit = rateLimitRequest as jest.MockedFunction<typeof rateLimitRequest>
const mockedAggregate = aggregateFeeds as jest.MockedFunction<typeof aggregateFeeds>

describe('GET /api/news/rss', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns the rate-limit response when denied', async () => {
    const denied = { status: 429, json: async () => ({ error: 'Too Many Requests' }) }
    mockedRateLimit.mockResolvedValueOnce({
      allowed: false,
      response: denied as never,
    })

    const res = await GET(new NextRequest('http://localhost/api/news/rss'))
    expect(res).toBe(denied)
    expect(mockedAggregate).not.toHaveBeenCalled()
  })

  it('aggregates feeds when rate limit allows', async () => {
    const res = await GET(new NextRequest('http://localhost/api/news/rss'))
    expect(res.status).toBe(200)
    expect(mockedRateLimit).toHaveBeenCalledWith(expect.anything(), 'content')
    expect(mockedAggregate).toHaveBeenCalled()
  })

  it('returns source health and no-store for the featured response too', async () => {
  const res = await GET(new NextRequest('http://localhost/api/news/rss?featured=true'));
  expect(await res.json()).toMatchObject({ sources: [{ id: 'nws-alerts', state: 'unavailable' }], featured: null });
  expect(res.headers).toMatchObject({ 'Cache-Control': 'no-store' });
});

  it('passes category, query and section pagination through without the legacy item cap', async () => {
    const res = await GET(new NextRequest('http://localhost/api/news/rss?view=sections&section=reading&q=clouds&offset=48&categories=science'));
    expect(browseFeeds).toHaveBeenCalledWith({ categories: ['science'], maxAge: 72, section: 'reading', query: 'clouds', offset: 48 });
    expect(mockedAggregate).not.toHaveBeenCalled();
    expect(await res.json()).toMatchObject({ status: 'ok', sections: [], activeIds: [] });
    expect(res.headers).toMatchObject({ 'Cache-Control': 'no-store' });
  });

  it.each(['section=unknown', 'offset=-1', 'offset=NaN', 'offset=1.5', 'q=' + 'x'.repeat(201)])('rejects invalid browse input: %s', async query => {
    const res = await GET(new NextRequest(`http://localhost/api/news/rss?view=sections&${query}`));
    expect(res.status).toBe(400);
    expect(browseFeeds).not.toHaveBeenCalled();
  });
})
