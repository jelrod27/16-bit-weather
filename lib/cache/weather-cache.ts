import { createTtlCache } from './ttl-cache'

interface Reading<T> {
  storedAt: number
  value: T
}

interface WeatherCacheOptions<T> {
  name: string
  ttlMs: number
  maxEntries: number
  /** Extra retention on provider failure only. Never advances storedAt. */
  fallbackMs?: number
  usable?: (value: T) => boolean
}

// A slow or unavailable cache must not take the weather service down with it.
export async function bestEffort<T>(operation: () => Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | number | undefined
  try {
    return await Promise.race([
      operation(),
      new Promise<undefined>(resolve => { timer = setTimeout(resolve, 150) }),
    ])
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/** Cache only public weather and aviation data. Authentication, quotas and headers stay per request. */
export function createWeatherCache<T>({ name, ttlMs, maxEntries, usable, fallbackMs = 0 }: WeatherCacheOptions<T>): {
  get: (key: string) => T | undefined
  load: (key: string, loader: () => Promise<T>, complete?: (value: T) => boolean) => Promise<T>
} {
  const retention = ttlMs + fallbackMs
  const local = createTtlCache<Reading<T>>({ ttlMs: retention, maxEntries })

  function fresh(entry: Reading<T> | null | undefined, limit = ttlMs): entry is Reading<T> {
    if (!entry || entry.value == null || !Number.isFinite(entry.storedAt)) return false
    const age = Date.now() - entry.storedAt
    return age >= 0 && age < limit && (!usable || usable(entry.value))
  }

  function get(key: string): T | undefined {
    const entry = local.get(key)
    if (fresh(entry)) return entry.value
    if (!fresh(entry, retention)) local.delete(key)
    return undefined
  }

  return {
    get,
    async load(key, loader, complete) {
      const hit = get(key)
      if (hit !== undefined) return hit
      const result = await local.load(key, async () => {
        // Scope reads and writes to this deployment. A preview can never
        // populate production, and different instances retain the original age.
        const deployment = process.env.VERCEL_DEPLOYMENT_ID
        const id = JSON.stringify([deployment, name, key])
        const cache = deployment ? await bestEffort(async () => {
          const { getCache } = await import('@vercel/functions')
          return getCache({ namespace: 'weather' })
        }) : null
        let fallback = local.get(key)
        if (cache) {
          const entry = await bestEffort(() => cache.get(id)) as Reading<T> | undefined
          if (fresh(entry, retention) && (!complete || complete(entry.value))) {
            if (Date.now() - entry.storedAt < ttlMs) return entry
            if (!fallback || entry.storedAt > fallback.storedAt) fallback = entry
          }
        }
        let value: T
        try {
          value = await loader()
        } catch (error) {
          if (fallbackMs && fresh(fallback, retention) && (!complete || complete(fallback.value))) return fallback
          throw error
        }
        const entry = { value, storedAt: Date.now() }
        if (cache && fresh(entry) && (!complete || complete(value))) {
          await bestEffort(() => cache.set(id, entry, { ttl: Math.ceil(retention / 1000), name }))
        }
        return entry
      }, undefined, true) // The local tier may still hold a fallback-only value.
      if (complete && !complete(result.value)) local.delete(key)
      return result.value
    },
  }
}
