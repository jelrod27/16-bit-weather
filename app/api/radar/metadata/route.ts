import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { logger } from '@sentry/nextjs'
import { buildRadarMetadata, HRRR_RECOVERY_SECONDS, type HrrrFailureReason } from '@/lib/radar'
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

export const dynamic = 'force-dynamic'

function parseCoordinate(value: string | null): number | null {
  if (value == null || value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function GET(request: NextRequest) {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
  try {
    const lat = parseCoordinate(request.nextUrl.searchParams.get('lat'))
    const lon = parseCoordinate(request.nextUrl.searchParams.get('lon'))

    if (lat == null || lon == null) {
      return NextResponse.json(
        { error: 'Missing required parameters: lat, lon' },
        { status: 400, headers: rateLimitHeaders }
      )
    }

    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return NextResponse.json(
        { error: 'Coordinates out of valid range' },
        { status: 400, headers: rateLimitHeaders }
      )
    }

    let failure: HrrrFailureReason | undefined
    const metadata = await buildRadarMetadata(lat, lon, undefined, reason => { failure = reason })
    const observedOnly = metadata.refreshIntervalSeconds === HRRR_RECOVERY_SECONDS
    if (failure || observedOnly) {
      logger.warn('Radar forecast fallback', {
        provider: 'iem-hrrr',
        mode: observedOnly ? 'observed-only' : 'cached-run',
        reason: failure ?? 'no-future-frames',
        frameCount: metadata.frames.length,
        refreshIntervalSeconds: metadata.refreshIntervalSeconds,
      })
    }

    return NextResponse.json(metadata, {
        headers: {
          // A degraded response must expire before the next recovery poll.
          'Cache-Control': observedOnly
            ? 'public, s-maxage=20'
            : 'public, s-maxage=120, stale-while-revalidate=60',
          ...rateLimitHeaders,
      },
    })
  } catch (error) {
    logRouteError('radar-metadata', error)
    return NextResponse.json(
      { error: 'Failed to build radar metadata' },
      { status: 500 }
    )
  }
  }, { context: 'radar-metadata' })
}
