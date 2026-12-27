/**
 * Shared API route ceremony: rate-limit, run the handler, and turn anything it
 * throws into a logged, Sentry-visible, consistently shaped error response.
 *
 * Deliberately does NOT normalize each route's status code or message: those
 * are part of a route's existing contract with its callers, so they are passed
 * in per route. The mechanism is shared; the wording is not.
 */

import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { rateLimitRequest, type RateLimitBucket } from '@/lib/services/weather-rate-limiter'
import { logRouteError } from '@/lib/error-utils'

export type RateLimitHeaders = Record<string, string>

export type ApiRouteContext = {
  request: NextRequest
  rateLimitHeaders: RateLimitHeaders
}

export interface ApiRouteOptions {
  /**
   * Log/Sentry tag for this route, e.g. 'space-weather/kp-index'. Defaults to
   * the request pathname.
   */
  context?: string
  /**
   * Run the rate-limit gate. Default true. Cron routes authenticate by secret
   * and must not be limited by caller identity.
   */
  rateLimit?: boolean
  /**
   * Isolated quota. Default `weather`. Use `account` for user alerts/prefs,
   * `content` for news, `tiles` for radar/GFS image proxies, so those reads
   * cannot 429 city search.
   */
  rateLimitBucket?: RateLimitBucket
  /** Body message when the handler throws. Default 'Internal server error'. */
  errorMessage?: string
  /** Status when the handler throws. Default 500. */
  errorStatus?: number
}

/**
 * Thrown by a handler to return a specific status without the wrapper treating
 * it as an unexpected failure. Not reported to Sentry — these are expected
 * outcomes (bad input, upstream 404), not defects.
 */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function withApiRoute(
  request: NextRequest,
  handler: (ctx: ApiRouteContext) => Promise<NextResponse>,
  options: ApiRouteOptions = {},
): Promise<NextResponse> {
  const {
    context = request.nextUrl?.pathname ?? 'api',
    rateLimit = true,
    rateLimitBucket = 'weather',
    errorMessage = 'Internal server error',
    errorStatus = 500,
  } = options

  let rateLimitHeaders: RateLimitHeaders = {}

  if (rateLimit) {
    const result = await rateLimitRequest(request, rateLimitBucket)
    if (!result.allowed) return result.response
    rateLimitHeaders = result.headers
  }

  try {
    return await handler({ request, rateLimitHeaders })
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }

    logRouteError(context, error)
    return NextResponse.json({ error: errorMessage }, { status: errorStatus })
  }
}
