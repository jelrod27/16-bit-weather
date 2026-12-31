import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { createTtlCache } from '@/lib/cache/ttl-cache'
import { logRouteError } from '@/lib/error-utils'
import { IEM_HRRR_MAX_NATIVE_ZOOM } from '@/lib/radar/hrrr'
import { hrrrTileIntersectsCoverage } from '@/lib/radar/hrrr/coverage'
import { isHrrrTransportFailure, TILE_FETCH_TIMEOUT_MS, withHrrrTransportRetry } from '@/lib/radar/hrrr/transport'
import { withApiRoute } from '@/lib/api/with-api-route'

const RAINVIEWER_TILE_HOST = 'https://tilecache.rainviewer.com'
const IEM_TILE_BASE = 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0'
// Leave half of the player's three-second wait for a second connection at any zoom.
const HRRR_TILE_STALL_MS = 1500
const TILE_CACHE_TTL_MS = 10 * 60 * 1000
const TILE_STALE_TTL_MS = 60 * 60 * 1000
const MAX_TILE_CACHE_ENTRIES = 512

/** Allowed RainViewer tile paths — blocks open proxy abuse. */
const RAINVIEWER_TILE_PATH =
  /^v2\/(?:radar\/[a-f0-9]+\/(256|512)\/\d+\/\d+\/\d+\/\d+\/[01]_[01]\.png|coverage\/0\/(256|512)\/\d+\/\d+\/\d+\/0\/0_0\.png)$/

/** Allowed Iowa Environmental Mesonet NOAA HRRR future reflectivity tile paths. */
const IEM_HRRR_TILE_PATH =
  /^iem\/hrrr::REF[DP]-F\d{4}-(?:\d{12}|0)\/(\d{1,2})\/(\d+)\/(\d+)\.png$/

// Older map clients still request the full world. Give image decoders a
// transparent pixel only for valid coordinates wholly outside the forecast.
const OUTSIDE_COVERAGE_PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==',
  'base64',
)).buffer

function resolveTile(joined: string) {
  if (RAINVIEWER_TILE_PATH.test(joined)) {
    return { upstream: `${RAINVIEWER_TILE_HOST}/${joined}` }
  }
  const match = IEM_HRRR_TILE_PATH.exec(joined)
  if (!match) return null
  const [z, x, y] = match.slice(1).map(Number)
  if (z > IEM_HRRR_MAX_NATIVE_ZOOM || x >= 2 ** z || y >= 2 ** z) return null
  if (!hrrrTileIntersectsCoverage(z, x, y)) return { upstream: null }
  return { upstream: `${IEM_TILE_BASE}/${joined.slice('iem/'.length)}` }
}

interface CachedTile {
  body: ArrayBuffer
  contentType: string
}

class RainViewerTileHttpError extends Error {
  constructor(readonly status: number) {
    super(`RainViewer tile fetch failed: ${status}`)
    this.name = 'RainViewerTileHttpError'
  }
}

// The stale window and the size bound are the cache's own concerns; the route
// only decides when a stale tile is acceptable.
const tileCache = createTtlCache<CachedTile>({
  ttlMs: TILE_CACHE_TTL_MS,
  staleMs: TILE_STALE_TTL_MS - TILE_CACHE_TTL_MS,
  maxEntries: MAX_TILE_CACHE_ENTRIES,
})

function tileResponse(
  body: ArrayBuffer,
  contentType: string,
  cacheControl: string,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return new NextResponse(body, {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      ...extraHeaders,
    },
  })
}

async function fetchTileOnce(upstream: string, signal: AbortSignal): Promise<CachedTile> {
  const response = await fetch(upstream, {
    signal,
    headers: { Accept: 'image/png,image/*' },
    cache: 'no-store',
  })

  if (!response.ok) {
    // Deliberately does NOT return a stale tile here. cache.load() stores
    // whatever the loader resolves to, which would re-stamp the old bytes as
    // freshly fetched and let a persistently 429ing tile stay "fresh" forever,
    // past the stale ceiling. Throwing hands the stale fallback to the GET
    // handler's catch, which serves it via getStale (no re-stamp) with the
    // weaker cache-control it deserves.
    throw new RainViewerTileHttpError(response.status)
  }

  return {
    body: await response.arrayBuffer(),
    contentType: response.headers.get('content-type') ?? 'image/png',
  }
}

async function fetchUpstreamTile(upstream: string, key: string): Promise<CachedTile> {
  const forecast = upstream.startsWith(IEM_TILE_BASE)
  if (!forecast || tileCache.getStale(key)) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TILE_FETCH_TIMEOUT_MS)
    // The fallback can expire or be evicted while the refresh is in flight.
    const stallTimer = forecast ? setTimeout(() => {
      if (tileCache.getStale(key)) controller.abort()
    }, HRRR_TILE_STALL_MS) : undefined
    try {
      return await fetchTileOnce(upstream, controller.signal)
    } finally {
      clearTimeout(stallTimer)
      clearTimeout(timer)
    }
  }
  return withHrrrTransportRetry(
    // Allow the recovery connection a full fetch window after the initial stall.
    TILE_FETCH_TIMEOUT_MS + HRRR_TILE_STALL_MS,
    signal => fetchTileOnce(upstream, signal),
    HRRR_TILE_STALL_MS,
  )
}

// OpenLayers loads anonymous images. MapLibre fetches the same tiles as
// binary data. Keep navigations and non-browser API clients on the JSON path.
function isMapTileRequest(request: NextRequest): boolean {
  const { headers } = request
  const destination = headers.get('sec-fetch-dest')
  return request.method === 'GET'
    && headers.get('accept')?.startsWith('image/') === true
    && headers.get('sec-fetch-site') === 'same-origin'
    && headers.get('sec-fetch-mode') === 'cors'
    && (destination === 'image' || destination === 'empty')
    && !headers.has('authorization')
    && !headers.has('sentry-trace')
    && !headers.has('baggage')
    && !headers.has('traceparent')
    && !headers.has('tracestate')
    && !headers.has('x-vercel-protection-bypass')
    && !headers.has('x-vercel-trusted-oidc-idp-token')
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  return withApiRoute(request, async ({ rateLimitHeaders }) => {
  try {
    const { path } = await context.params
    const joined = path.join('/')
    const tile = resolveTile(joined)

    if (!tile) {
      return NextResponse.json({ error: 'Invalid radar tile path' }, { status: 400, headers: rateLimitHeaders })
    }

    const { upstream } = tile
    if (!upstream) {
      return tileResponse(OUTSIDE_COVERAGE_PNG, 'image/png', 'public, max-age=3600', rateLimitHeaders)
    }

    try {
      // Serves a fresh tile, or coalesces concurrent misses into one upstream
      // fetch and stores the result.
      const { body, contentType } = await tileCache.load(joined, () =>
        fetchUpstreamTile(upstream, joined),
      )
      return tileResponse(
        body,
        contentType,
        'public, max-age=300, s-maxage=600, stale-while-revalidate=120',
        rateLimitHeaders,
      )
    } catch (error) {
      const stale = tileCache.getStale(joined)
      const upstreamStatus = error instanceof RainViewerTileHttpError ? error.status : undefined
      const missing = upstreamStatus === 404
      const diagnostics = { tile: joined, upstreamStatus, staleFallback: Boolean(stale) }

      if (missing) {
        // A missing upstream image is not evidence of an expired frame or an
        // application defect. Keep the failure visible without inventing pixels.
        Sentry.addBreadcrumb({
          category: 'radar.tile',
          level: 'warning',
          message: 'RainViewer tile unavailable',
          data: diagnostics,
        })
      } else {
        logRouteError('radar-tile', error, diagnostics)
      }

      if (stale) {
        return tileResponse(
          stale.body,
          stale.contentType,
          'public, max-age=60, stale-while-revalidate=300',
          rateLimitHeaders,
        )
      }
      // After a transport failure the browser may still have a working path
      // to IEM. Only redirect to the exact tile validated by resolveTile().
      if (upstream.startsWith(IEM_TILE_BASE) && isHrrrTransportFailure(error) && isMapTileRequest(request)) {
        return NextResponse.redirect(upstream, {
          status: 307,
          headers: { ...rateLimitHeaders, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
        })
      }
      return NextResponse.json(
        { error: missing ? 'Radar tile unavailable' : 'Failed to fetch radar tile' },
        { status: missing ? 404 : 502, headers: { ...rateLimitHeaders, 'Cache-Control': 'no-store' } },
      )
    }
  } catch (error) {
    logRouteError('radar-tile', error)
    return NextResponse.json({ error: 'Failed to process radar tile request' }, { status: 500 })
  }
  }, { rateLimitBucket: 'tiles', context: 'radar-tile' })
}
