import { createTtlCache } from '@/lib/cache/ttl-cache'
import { bestEffort } from '@/lib/cache/weather-cache'

const pauses = createTtlCache<number>({ ttlMs: 60_000, maxEntries: 256 })
const bulk = 'corridors'
const TRANSIENT_PAUSE_MS = 15_000

export function providerDeadline(retryAfter: string | null, fallbackMs = 60_000): number {
  const now = Date.now()
  const delay = retryAfter && /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '') - now
  return now + (Number.isFinite(delay) && delay > 0 ? delay : fallbackMs)
}

// Only deadlines are shared. A failed city or grid point must never disable
// other interactive requests. A bulk refresh yields to any forecast API 429.
async function deadline(key: string, until?: number): Promise<number> {
  const deployment = process.env.VERCEL_DEPLOYMENT_ID
  const id = JSON.stringify([deployment, key])
  const local = pauses.get(id) ?? 0
  if (local > Date.now() && (!until || until <= local)) return local
  if (until && until > local) pauses.set(id, until, until - Date.now())
  const shared = deployment ? await bestEffort(async () => {
    const { getCache } = await import('@vercel/functions')
    const cache = getCache({ namespace: 'weather-backoff' })
    const previous = await cache.get(id)
    const saved = typeof previous === 'number' && Number.isFinite(previous) ? previous : 0
    const target = Math.max(until ?? 0, local, saved)
    const ttl = Math.ceil((target - Date.now()) / 1000)
    if (until && target > saved && ttl > 0) {
      await cache.set(id, target, { ttl, name: 'open-meteo-pause' })
    }
    return target
  }) : 0
  const target = Math.max(pauses.get(id) ?? 0, shared ?? 0, until ?? 0)
  if (target > Date.now()) pauses.set(id, target, target - Date.now())
  return target
}

export function corridorDeadline(until?: number): Promise<number> {
  return deadline(bulk, until)
}

export class ProviderBusyError extends Error {
  constructor(readonly retryAt: number, status?: number) {
    super(status ? `Open-Meteo Forecast API error ${status}: temporarily unavailable` : 'Open-Meteo forecast on cooldown')
  }
}

export function providerRefusal(response: Response): ProviderBusyError | undefined {
  if (![429, 502, 503, 504].includes(response.status)) return
  const delay = response.status === 429 ? 60_000 : TRANSIENT_PAUSE_MS
  const retryAt = providerDeadline(response.headers?.get('retry-after') ?? null, delay)
  void response.body?.cancel().catch(() => {})
  return new ProviderBusyError(retryAt, response.status)
}

export function providerTimeout(error: unknown): ProviderBusyError | undefined {
  // A browser disconnect (AbortError) says nothing about provider health.
  if (error && typeof error === 'object' && 'name' in error && error.name === 'TimeoutError') {
    return new ProviderBusyError(Date.now() + TRANSIENT_PAUSE_MS)
  }
}

// Call only on cache misses, with unsigned keys. Do not retain response bodies,
// user identifiers, or credentials. Cache outages fail open to the provider.
export async function requestWithBackoff(key: string, send: () => Promise<Response>): Promise<Response> {
  const until = await deadline(key)
  if (until > Date.now()) throw new ProviderBusyError(until)
  let response: Response
  try {
    response = await send()
  } catch (error) {
    const timeout = providerTimeout(error)
    if (!timeout) throw error
    throw new ProviderBusyError(await deadline(key, timeout.retryAt))
  }
  const refusal = providerRefusal(response)
  if (!refusal) return response
  // Only a quota refusal on an interactive request should pause unrelated bulk work.
  const [retryAt] = await Promise.all([
    deadline(key, refusal.retryAt),
    response.status === 429 ? corridorDeadline(refusal.retryAt) : undefined,
  ])
  throw new ProviderBusyError(retryAt, response.status)
}
