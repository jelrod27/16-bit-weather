/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/aviation/aircraft/photo/route';

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: async () => ({ allowed: true, headers: {} }),
}));
jest.mock('@/lib/error-utils', () => ({ logRouteError: jest.fn() }));

const photo = {
  thumbnail: { src: 'https://t.plnspttrs.net/01/photo_t.jpg' },
  thumbnail_large: { src: 'https://t.plnspttrs.net/01/photo_280.jpg' },
  photographer: 'Test Photographer',
  link: 'https://www.planespotters.net/photo/1/test-plane?utm_source=api',
};
const request = (hex = 'A12A7B') => GET(new NextRequest(
  'https://www.16bitweather.co/api/aviation/aircraft/photo?hex=' + encodeURIComponent(hex),
));

afterEach(() => jest.restoreAllMocks());

it('identifies the application to Planespotters and preserves credited thumbnail URLs', async () => {
  const upstream = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ photos: [photo] }));
  const res = await request();
  expect(upstream).toHaveBeenCalledTimes(1);
  expect(upstream).toHaveBeenCalledWith('https://api.planespotters.net/pub/photos/hex/a12a7b', expect.objectContaining({
    headers: expect.objectContaining({ 'User-Agent': expect.stringMatching(/^16BitWeather\/.*https:\/\/www\.16bitweather\.co\//) }),
  }));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ photos: [photo] });
  expect(res.headers.get('cache-control')).toBe('public, s-maxage=86400');
});

it('skips uncredited photos and unsafe links and keeps the valid standard thumbnail', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ photos: [
    { ...photo, photographer: '  ' },
    { ...photo, link: 'javascript:alert(1)' },
    { ...photo, thumbnail: { src: 'https://t.plnspttrs.net.example.com/photo.jpg' } },
    { ...photo, thumbnail_large: { src: 'http://t.plnspttrs.net/insecure' } },
  ] }));
  expect(await (await request()).json()).toEqual({ photos: [{
    thumbnail: photo.thumbnail, link: photo.link, photographer: photo.photographer,
  }] });
});

it('rejects relative, credentialed and nonstandard origin URLs before sharing photos', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ photos: [
    { ...photo, link: 'https:www.planespotters.net/photo/1' },
    { ...photo, link: 'https://guest@www.planespotters.net/photo/1' },
    { ...photo, link: 'https://www.planespotters.net:8080/photo/1' },
    ...[
      'https:t.plnspttrs.net/photo.jpg',
      'https://guest@t.plnspttrs.net/photo.jpg',
      'https://t.plnspttrs.net:8080/photo.jpg',
    ].map(src => ({ ...photo, thumbnail: { src } })),
  ] }));
  expect(await (await request()).json()).toEqual({ photos: [] });
});

it('only briefly caches an aircraft with no photo', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({ photos: [] }));
  const res = await request();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ photos: [] });
  expect(res.headers.get('cache-control')).toBe('public, s-maxage=300');
});

it('does not retry a throttled photo request or cache a failure', async () => {
  const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 429 }));
  const res = await request();
  expect(upstream).toHaveBeenCalledTimes(1);
  expect(res.status).toBe(502);
  expect(res.headers.get('cache-control')).toBeNull();
  expect(await res.json()).toMatchObject({ photos: [] });
});

it('rejects invalid aircraft identifiers before contacting the provider', async () => {
  const upstream = jest.spyOn(global, 'fetch');
  expect((await request('abc/123')).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});
