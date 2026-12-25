import type { FetchWithTimeoutOptions } from '../fetch-with-timeout'
import { providerOrigin } from './open-meteo-routes'

/** Sign only known provider URLs at the server fetch boundary. Never return a
 * signed URL to a browser, include it in a cache key or log it on failure. */
export function openMeteoEndpoint(input: string | URL): string {
  const key = typeof window === 'undefined' && process.env.OPEN_METEO_API_KEY?.trim()
  if (!key) return String(input)
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !['api.open-meteo.com', 'air-quality-api.open-meteo.com'].includes(url.hostname)) {
    throw new Error('Unexpected Open-Meteo host')
  }
  url.hostname = 'customer-' + url.hostname
  url.searchParams.set('apikey', key)
  return url.toString()
}

/** Only the server may attach the relay credential. Keep the provider
 * URL unchanged for cache keys, deduplication and quota backoff. */
export function openMeteoRequest(
  input: string | URL,
  options: FetchWithTimeoutOptions,
): [string, FetchWithTimeoutOptions] {
  if (typeof window !== 'undefined' || process.env.OPEN_METEO_API_KEY?.trim()) {
    return [openMeteoEndpoint(input), options]
  }
  // Existing preview deployments opt in with the pair alone. Production and
  // isolated Lighthouse servers require explicit activation. Direct is a
  // rollback switch, never a retry path following an upstream refusal.
  const mode = process.env.OPEN_METEO_TRANSPORT?.trim()
  if (mode === 'direct') return [String(input), options]
  if (mode && mode !== 'worker') throw new Error('Invalid Open-Meteo transport')
  if (!mode && process.env.VERCEL_ENV !== 'preview') return [String(input), options]
  const origin = process.env.OPEN_METEO_WORKER_ORIGIN?.trim()
  const token = process.env.OPEN_METEO_WORKER_TOKEN?.trim()
  if (!mode && !origin && !token) return [String(input), options]
  if (!origin || !token || !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin)) {
    throw new Error('Invalid Open-Meteo Worker configuration')
  }
  const url = new URL(input)
  if (url.origin !== providerOrigin(url.pathname) || url.username || url.password ||
      url.searchParams.has('apikey')) {
    throw new Error('Unexpected Open-Meteo request')
  }
  const headers = new Headers(options.headers)
  headers.set('Authorization', 'Bearer ' + token)
  return [origin + url.pathname + url.search, { ...options, headers, redirect: 'error' }]
}
