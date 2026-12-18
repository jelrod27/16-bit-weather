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

jest.mock('@/lib/services/weather-rate-limiter', () => ({
  rateLimitRequest: jest.fn().mockResolvedValue({ allowed: true }),
}));

import { rateLimitRequest } from '@/lib/services/weather-rate-limiter';
import { NextRequest, NextResponse } from 'next/server';
import { GET as getOg } from '@/app/api/og/route';
import { GET as getBlogOg } from '@/app/api/og/blog/route';

describe('OG image routes', () => {
  beforeEach(() => {
    imageResponseMock.mockClear();
    jest.mocked(rateLimitRequest).mockClear();
  });

  it.each([getOg, getBlogOg])('checks the content budget before rendering an image', async (handler) => {
    const request = new NextRequest('https://example.invalid/api/og');
    const response = NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
    jest.mocked(rateLimitRequest).mockResolvedValueOnce({ allowed: false, response });
    expect(await handler(request)).toBe(response);
    expect(rateLimitRequest).toHaveBeenCalledTimes(1);
    expect(rateLimitRequest).toHaveBeenCalledWith(request, 'content');
    expect(imageResponseMock).not.toHaveBeenCalled();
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

  it('does not emit a lone surrogate when clamping at 200 code units on /api/og and /api/og/blog', async () => {
    const boundaryText = `${'A'.repeat(199)}🌩`;
    const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

    const assertNoLoneSurrogate = (value: unknown) => {
      if (typeof value === 'string') {
        expect(value).not.toMatch(loneSurrogate);
      } else if (Array.isArray(value)) {
        value.forEach(assertNoLoneSurrogate);
      } else if (value && typeof value === 'object') {
        Object.values(value).forEach(assertNoLoneSurrogate);
      }
    };

    const ogRes = await getOg(
      new NextRequest(
        `https://www.16bitweather.co/api/og?title=${encodeURIComponent(boundaryText)}&subtitle=${encodeURIComponent(boundaryText)}`,
      ),
    );
    const ogPayload = await ogRes.text();
    expect(ogPayload).toContain('A'.repeat(199));
    expect(ogPayload).not.toContain('🌩');
    expect(ogPayload).not.toMatch(/\\ud[89a-f][0-9a-f]{2}/i);
    assertNoLoneSurrogate(JSON.parse(ogPayload));

    const blogRes = await getBlogOg(
      new NextRequest(
        `https://www.16bitweather.co/api/og/blog?title=${encodeURIComponent(boundaryText)}&subtitle=${encodeURIComponent(boundaryText)}&type=${encodeURIComponent(boundaryText)}`,
      ),
    );
    const blogPayload = await blogRes.text();
    expect(blogPayload).toContain('A'.repeat(199));
    expect(blogPayload).not.toContain('🌩');
    expect(blogPayload).not.toMatch(/\\ud[89a-f][0-9a-f]{2}/i);
    assertNoLoneSurrogate(JSON.parse(blogPayload));
  });
});
