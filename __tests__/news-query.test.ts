import {
  buildNewsHref,
  extractLocationNewsToken,
  parseNewsSearchParams,
} from '@/lib/news/query';
import { getNewsCategoryToolLink, resolveNewsCardTarget } from '@/lib/news/card-target';
import type { RSSItem } from '@/lib/services/rss/parse-feed';

function baseItem(overrides: Partial<RSSItem> = {}): RSSItem {
  return {
    id: 'test-1',
    title: 'Sample report',
    description: 'Description',
    url: 'https://www.noaa.gov/sample',
    source: 'NOAA',
    sourceId: 'noaa',
    category: 'climate',
    priority: 'medium',
    timestamp: new Date('2026-10-11T12:00:00Z'),
    ...overrides,
  };
}

describe('news URL query helpers', () => {
  it('parses valid params and sanitizes unknown or out-of-range inputs', () => {
    expect(parseNewsSearchParams({})).toEqual({ category: 'all', query: '', offset: 0 });
    expect(parseNewsSearchParams({ category: 'space', q: '  aurora  ', section: 'reading', offset: '24' })).toEqual({
      category: 'space',
      query: 'aurora',
      section: 'reading',
      offset: 24,
    });
    expect(parseNewsSearchParams({ category: 'bogus', section: 'unknown', offset: '24' })).toEqual({
      category: 'all',
      query: '',
      offset: 0,
    });
  });

  it('builds minimal canonical /news URLs', () => {
    expect(buildNewsHref({ category: 'all', query: '', offset: 0 })).toBe('/news');
    expect(buildNewsHref({ category: 'severe', query: 'Texas', section: 'active', offset: 24 })).toBe(
      '/news?category=severe&q=Texas&section=active&offset=24',
    );
  });

  it('extracts concise location tokens for the Near filter pill', () => {
    expect(extractLocationNewsToken('San Ramon, California')).toBe('San Ramon');
    expect(extractLocationNewsToken('Denver')).toBe('Denver');
    expect(extractLocationNewsToken('   ')).toBeNull();
    expect(extractLocationNewsToken('A')).toBeNull();
  });
});

describe('news card target & tool links', () => {
  it('routes NWS alerts and raw api.weather.gov alert links internally to /warnings', () => {
    expect(
      resolveNewsCardTarget(
        baseItem({
          sourceId: 'nws-alerts',
          url: 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.abc',
          hazard: { event: 'Freeze Warning', messageId: 'urn:oid:2.49.0.1.840.0.abc' },
        }),
      ),
    ).toEqual({
      href: '/warnings/urn%3Aoid%3A2.49.0.1.840.0.abc',
      external: false,
      actionLabel: 'VIEW WARNING',
    });

    expect(
      resolveNewsCardTarget(
        baseItem({
          url: 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.xyz',
        }),
      ),
    ).toEqual({
      href: '/warnings/urn%3Aoid%3A2.49.0.1.840.0.xyz',
      external: false,
      actionLabel: 'VIEW WARNING',
    });
  });

  it('rejects unsafe schemes and maps categories to internal live tools', () => {
    expect(resolveNewsCardTarget(baseItem({ url: 'javascript:alert(1)' }))).toBeNull();
    expect(getNewsCategoryToolLink('all')).toBeNull();
    expect(getNewsCategoryToolLink('severe')?.href).toBe('/severe');
    expect(getNewsCategoryToolLink('hurricanes')?.href).toBe('/tropical');
    expect(getNewsCategoryToolLink('space')?.href).toBe('/space-weather');
    expect(getNewsCategoryToolLink('earthquakes')?.href).toBe('/earth-sciences');
  });
});
