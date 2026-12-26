/**
 * 16-Bit Weather Platform - WIS API Route
 *
 * Lightweight endpoint returning the current Weather Intensity Score.
 * Legacy compatibility only. The Warning Center reports distinct events.
 */

import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { getWISScore } from '@/lib/services/nws-alerts-service'
import { logRouteError } from '@/lib/error-utils'
import { withApiRoute } from '@/lib/api/with-api-route'

// Only share overlapping national reads within this instance. The CDN owns freshness.
let pendingScore: ReturnType<typeof getWISScore> | undefined

export async function GET(request: NextRequest) {
  return withApiRoute(request, async () => {
    try {
      pendingScore ??= getWISScore().finally(() => {
        pendingScore = undefined
      })
      const wis = await pendingScore

      // Never put caller-specific rate limit headers on a shared response.
      return NextResponse.json(wis, {
        headers: {
          'Cache-Control': 'public, max-age=0, must-revalidate',
          'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30',
        },
      })
    } catch (error) {
      logRouteError('WIS API', error)
      return NextResponse.json(
        { error: 'Failed to fetch WIS score' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      )
    }
  }, { context: 'WIS API' })
}
