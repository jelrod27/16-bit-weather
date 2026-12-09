/** @jest-environment node */

const imageResponseMock = jest.fn(
  (element: unknown, options: { width: number; height: number; headers?: Record<string, string> }) =>
    new Response(JSON.stringify({ element, width: options.width, height: options.height }), {
      status: 200,
      headers: options.headers,
    }),
);

jest.mock('next/og', () => ({
  ImageResponse: function MockImageResponse(
    element: unknown,
    options: { width: number; height: number; headers?: Record<string, string> },
  ) {
    return imageResponseMock(element, options);
  },
}));

import { NextRequest } from 'next/server';
import { GET as getOg } from '@/app/api/og/route';
import { GET as getBlogOg } from '@/app/api/og/blog/route';

describe('OG image routes', () => {
  beforeEach(() => {
    imageResponseMock.mockClear();
  });

  it('sets immutable-friendly CDN Cache-Control, clamps inputs, and avoids textShadow on /api/og', async () => {
    const longTitle = 'T'.repeat(300);
    const longSubtitle = 'S'.repeat(300);
    const res = await getOg(
      new NextRequest(`https://www.16bitweather.co/api/og?title=${longTitle}&subtitle=${longSubtitle}`),
    );

    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
    );
    const payload = await res.text();
    expect(payload).not.toContain('textShadow');
    expect(payload).toContain('T'.repeat(200));
    expect(payload).not.toContain('T'.repeat(201));
    expect(payload).toContain('S'.repeat(200));
    expect(payload).not.toContain('S'.repeat(201));
  });

  it('sets CDN Cache-Control, clamps inputs, and avoids textShadow on /api/og/blog', async () => {
    const longTitle = 'B'.repeat(250);
    const longSubtitle = 'D'.repeat(250);
    const res = await getBlogOg(
      new NextRequest(
        `https://www.16bitweather.co/api/og/blog?title=${longTitle}&subtitle=${longSubtitle}&type=severe`,
      ),
    );

    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
    );
    const payload = await res.text();
    expect(payload).not.toContain('textShadow');
    expect(payload).toContain('B'.repeat(200));
    expect(payload).not.toContain('B'.repeat(201));
    expect(payload).toContain('D'.repeat(200));
    expect(payload).not.toContain('D'.repeat(201));
  });
});
