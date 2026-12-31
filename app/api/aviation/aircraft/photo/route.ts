import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

// https://www.planespotters.net/photo/api — keep the original links and
// attribution together. Only the viewer's browser fetches the image itself.
// Require the literal HTTPS origin and slash. A scheme without // can
// resolve relative to the tracker in a browser even if new URL accepts it.
const providerUrl = (origin: string) => z.url().refine(url => url.startsWith(origin + '/'));
const thumbnail = z.object({
  src: providerUrl('https://t.plnspttrs.net'),
});
const photo = z.object({
  photographer: z.string().trim().min(1),
  link: providerUrl('https://www.planespotters.net'),
  thumbnail,
  thumbnail_large: thumbnail.optional().catch(undefined),
});
const responseSchema = z.object({ photos: z.array(photo.nullable().catch(null)) });

export async function GET(request: NextRequest) {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
    try {
      const hex = request.nextUrl.searchParams.get('hex')?.trim().toLowerCase() ?? '';
      if (!/^[0-9a-f]{6}$/.test(hex)) {
        return NextResponse.json(
          { error: 'hex must be a 6-char ICAO24' },
          { status: 400, headers: rateLimitHeaders },
        );
      }

      const res = await fetchWithTimeout(
        `https://api.planespotters.net/pub/photos/hex/${hex}`,
        {
          timeoutMs: 8_000,
          maxRetries: 1,
          retryOnRateLimit: false,
          headers: {
            Accept: 'application/json',
            'User-Agent': '16BitWeather/1.0 (+https://www.16bitweather.co/about)',
          },
        },
      );

      if (!res.ok) {
        return NextResponse.json(
          { photos: [], error: `Photo upstream ${res.status}` },
          { status: 502, headers: rateLimitHeaders },
        );
      }

      const { photos } = responseSchema.parse(await res.json());
      const first = photos.find(item => item !== null);
      return NextResponse.json({ photos: first ? [first] : [] }, {
        headers: {
          ...rateLimitHeaders,
          'Cache-Control': first ? 'public, s-maxage=86400' : 'public, s-maxage=300',
        },
      });
    } catch (err) {
      logRouteError('aviation/aircraft/photo', err);
      return NextResponse.json({ photos: [], error: 'Photo lookup failed' }, { status: 502 });
    }
  })
}
