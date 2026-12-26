/**
 * 16-Bit Weather Platform - Weather API Rate Limiter
 *
 * Per-user / per-IP dual window. Buckets are isolated so hub reads (alerts,
 * news), account routes, and radar tiles cannot starve city search.
 *
 * Weather defaults: 400/hour + 90/5min burst — one search fans out to
 * geocode + forecast + AQ + pollen (and often a second geocode). Env overrides
 * still apply to the weather bucket:
 * - WEATHER_RATE_LIMIT_HOURLY
 * - WEATHER_RATE_LIMIT_BURST
 * - WEATHER_RATE_LIMIT_BURST_WINDOW_MS
 */

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/service-role-client';
import type { Database } from '@/lib/supabase/types';
import { getServerUser } from '@/lib/supabase/server';
import { createTtlCache } from '@/lib/cache/ttl-cache';

export type RateLimitBucket = 'weather' | 'account' | 'content' | 'tiles';

type BucketLimits = {
  hourly: number;
  burst: number;
  burstWindowMs: number;
};

function parseEnvInt(value: string | undefined, defaultValue: number): number {
  if (!value) return defaultValue;
  const parsed = parseInt(value, 10);
  return isNaN(parsed) || parsed <= 0 || parsed > 2147483647 ? defaultValue : parsed;
}

const WEATHER_CLAIM_TIMEOUT_MS = 4000;
const HOURLY_WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_BURST_WINDOW_MS = Math.min(HOURLY_WINDOW_MS, parseEnvInt(
  process.env.WEATHER_RATE_LIMIT_BURST_WINDOW_MS,
  300000,
));

const BUCKET_LIMITS: Record<RateLimitBucket, BucketLimits> = {
  weather: {
    hourly: parseEnvInt(process.env.WEATHER_RATE_LIMIT_HOURLY, 400),
    burst: parseEnvInt(process.env.WEATHER_RATE_LIMIT_BURST, 90),
    burstWindowMs: DEFAULT_BURST_WINDOW_MS,
  },
  account: { hourly: 240, burst: 60, burstWindowMs: DEFAULT_BURST_WINDOW_MS },
  content: { hourly: 180, burst: 40, burstWindowMs: DEFAULT_BURST_WINDOW_MS },
  // One radar pan + animation can request hundreds of tiles. Isolated so this
  // traffic cannot 429 geocode / forecast on the weather bucket.
  tiles: { hourly: 6000, burst: 1200, burstWindowMs: DEFAULT_BURST_WINDOW_MS },
};

function limitsFor(bucket: RateLimitBucket = 'weather'): BucketLimits {
  return BUCKET_LIMITS[bucket] ?? BUCKET_LIMITS.weather;
}

// Local development and tests only.
interface RateLimitEntry {
  count: number;
  resetTime: number;
  burstCount: number;
  burstResetTime: number;
}

const rateLimitStore = createTtlCache<RateLimitEntry>({ ttlMs: HOURLY_WINDOW_MS, maxEntries: 4096 });

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  burstRemaining: number;
  burstResetTime: number;
  limit: number;
  burstLimit: number;
}

/**
 * Extract client identifier from request
 * Priority: Supabase user ID, trusted ingress IP, then a shared anonymous quota.
 */
export async function getClientIdentifier(request: NextRequest): Promise<string> {
  // Try to get authenticated user first
  try {
    const user = await getServerUser();
    if (user?.id) {
      return `user:${user.id}`;
    }
  } catch {
    // Supabase not configured or error - fall through to IP
  }

  // Use the platform-controlled header on Vercel. Other deployments must
  // overwrite forwarding headers at their trusted ingress.
  if (process.env.VERCEL === '1') {
    return `ip:${request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || 'anonymous'}`;
  }

  const forwardedFor = request.headers.get('x-forwarded-for');
  const realIp = request.headers.get('x-real-ip');
  const ip = forwardedFor?.split(',')[0]?.trim() || realIp || 'anonymous';
  
  return `ip:${ip}`;
}

/**
 * Check rate limit for a client identifier.
 * Buckets are isolated: weather search cannot be starved by alerts/news.
 */
export function checkRateLimit(
  identifier: string,
  bucket: RateLimitBucket = 'weather',
): RateLimitResult {
  const { hourly: hourlyLimit, burst: burstLimit, burstWindowMs } = limitsFor(bucket);
  const now = Date.now();
  const storeKey = `${bucket}:${identifier}`;
  const entry = rateLimitStore.get(storeKey);

  if (!entry) {
    const newEntry: RateLimitEntry = {
      count: 1,
      resetTime: now + HOURLY_WINDOW_MS,
      burstCount: 1,
      burstResetTime: now + burstWindowMs,
    };
    rateLimitStore.set(storeKey, newEntry);

    return {
      allowed: true,
      remaining: hourlyLimit - 1,
      resetTime: newEntry.resetTime,
      burstRemaining: burstLimit - 1,
      burstResetTime: newEntry.burstResetTime,
      limit: hourlyLimit,
      burstLimit,
    };
  }

  if (now > entry.burstResetTime) {
    entry.burstCount = 0;
    entry.burstResetTime = now + burstWindowMs;
  }

  if (entry.burstCount >= burstLimit) {
    return {
      allowed: false,
      remaining: Math.max(0, hourlyLimit - entry.count),
      resetTime: entry.resetTime,
      burstRemaining: 0,
      burstResetTime: entry.burstResetTime,
      limit: hourlyLimit,
      burstLimit,
    };
  }

  if (entry.count >= hourlyLimit) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: entry.resetTime,
      burstRemaining: Math.max(0, burstLimit - entry.burstCount),
      burstResetTime: entry.burstResetTime,
      limit: hourlyLimit,
      burstLimit,
    };
  }

  entry.count++;
  entry.burstCount++;

  return {
    allowed: true,
    remaining: hourlyLimit - entry.count,
    resetTime: entry.resetTime,
    burstRemaining: burstLimit - entry.burstCount,
    burstResetTime: entry.burstResetTime,
    limit: hourlyLimit,
    burstLimit,
  };
}

/**
 * Create a 429 Too Many Requests response with Retry-After header
 */
export function createRateLimitResponse(result: RateLimitResult): NextResponse {
  const retryAfter = Math.ceil((result.burstResetTime - Date.now()) / 1000);
  const hourlyRetryAfter = Math.ceil((result.resetTime - Date.now()) / 1000);
  const effectiveRetryAfter = Math.max(1, result.remaining === 0 ? hourlyRetryAfter : retryAfter);

  return NextResponse.json(
    {
      error: 'Too Many Requests',
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Rate limit exceeded. Try again in ${effectiveRetryAfter} seconds.`,
      retryAfter: effectiveRetryAfter,
      limit: result.limit,
      remaining: result.remaining,
      burstLimit: result.burstLimit,
      burstRemaining: result.burstRemaining,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(effectiveRetryAfter),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': String(result.remaining),
        'X-RateLimit-Reset': String(Math.ceil(result.resetTime / 1000)),
        'X-RateLimit-Burst-Limit': String(result.burstLimit),
        'X-RateLimit-Burst-Remaining': String(result.burstRemaining),
        'X-RateLimit-Burst-Reset': String(Math.ceil(result.burstResetTime / 1000)),
        'Cache-Control': 'no-store',
      },
    }
  );
}

const quotaSchema = z.object({
  allowed: z.boolean(),
  remaining: z.number().int().nonnegative(),
  burstRemaining: z.number().int().nonnegative(),
  resetTime: z.number().int().positive(),
  burstResetTime: z.number().int().positive(),
});

async function claimSharedQuota(identifier: string, bucket: RateLimitBucket): Promise<RateLimitResult> {
  // A slow weather claim may already have incremented both counters.
  // Give that single write more time. Never replay it or bypass verification.
  const service = createServiceRoleSupabaseClient(
    bucket === 'weather' ? { timeoutMs: WEATHER_CLAIM_TIMEOUT_MS } : undefined,
  );
  if (!service) throw new Error('Missing rate limit store');

  // Keep raw addresses and account IDs out of the table. Web Crypto also
  // works in the Edge runtime used by image handlers.
  const namespace = process.env.VERCEL_ENV || 'production';
  const bytes = new TextEncoder().encode(`${namespace}:${bucket}:${identifier}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const { hourly, burst, burstWindowMs } = limitsFor(bucket);
  const args = {
    p_key_hash: key, p_hourly: hourly, p_burst: burst, p_burst_ms: burstWindowMs,
  } satisfies Database['public']['Functions']['claim_api_rate_limit']['Args'];
  const { data, error } = await service.rpc('claim_api_rate_limit', args as never);
  if (error) throw new Error('Rate limit claim failed');
  const quota = quotaSchema.parse(data);
  return { ...quota, limit: hourly, burstLimit: burst };
}

/**
 * Main rate limiting wrapper for weather API routes
 * Usage: Call this at the start of your route handler
 */
export async function rateLimitRequest(
  request: NextRequest,
  bucket: RateLimitBucket = 'weather',
): Promise<
  | { allowed: true; result: RateLimitResult; headers: Record<string, string> }
  | { allowed: false; response: NextResponse }
> {
  try {
    const identifier = await getClientIdentifier(request);
    const result = process.env.NODE_ENV === 'production'
      ? await claimSharedQuota(identifier, bucket)
      : checkRateLimit(identifier, bucket);

    if (!result.allowed) {
      return { allowed: false, response: createRateLimitResponse(result) };
    }

    return {
      allowed: true,
      result,
      headers: {
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': String(result.remaining),
        'X-RateLimit-Reset': String(Math.ceil(result.resetTime / 1000)),
        'X-RateLimit-Burst-Limit': String(result.burstLimit),
        'X-RateLimit-Burst-Remaining': String(result.burstRemaining),
        'X-RateLimit-Burst-Reset': String(Math.ceil(result.burstResetTime / 1000)),
      },
    };
  } catch {
    console.error('[weather-rate-limiter] Could not verify request quota');
    return {
      allowed: false,
      response: NextResponse.json(
        { error: 'Service temporarily unavailable' },
        { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } },
      ),
    };
  }
}
