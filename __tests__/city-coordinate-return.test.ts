/** @jest-environment node */
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

describe('Canonical city coordinate returns', () => {
  it('starts the exact place lookup only for a direct visit outside the catalog', async () => {
    const visit = (path: string, dest = 'document') => middleware(new NextRequest(
      'https://www.16bitweather.co/weather/' + path, { headers: { 'sec-fetch-dest': dest } },
    ));
    expect((await visit('madrid')).headers.get('link')).toContain('</api/weather/geocoding?q=Madrid&limit=1>');
    expect((await visit('madrid?location=51.5,-0.12')).headers.has('link')).toBe(false);
    expect((await visit('london')).headers.has('link')).toBe(false);
    expect((await visit('london-ontario-canada')).headers.has('link')).toBe(true);
    expect((await visit('new-york-ny')).headers.has('link')).toBe(false);
    expect((await visit('madrid', 'empty')).headers.has('link')).toBe(false);
    expect((await visit('94105')).headers.has('link')).toBe(false);
  });

  it.each(['new-york', 'New-York-NY'])('keeps the resolved location when redirecting %s', async (city) => {
    const response = await middleware(new NextRequest(`https://www.16bitweather.co/weather/${city}?location=40.7128%2C-74.006`));
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://www.16bitweather.co/weather/new-york-ny?location=40.7128%2C-74.006');
  });
  it.each(['new-york-ny', 'unknown-city', 'london-uk'])('does not redirect canonical or uncatalogued route %s', async (city) => {
    const response = await middleware(new NextRequest(`https://www.16bitweather.co/weather/${city}`));
    expect(response.headers.get('location')).toBeNull();
  });
});
