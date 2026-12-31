import { z } from 'zod'
import { ApiError } from '@/lib/api/with-api-route'
import { mayShowFiling, mayShowSchedule } from '@/lib/aviation/aircraft-privacy'
import { createTtlCache } from '@/lib/cache/ttl-cache'

const airport = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,4}$/)
const time = z.iso.datetime({ offset: true })
const leg = z.object({
  departure: airport,
  destination: airport,
  estimatedArrival: time.nullish(),
})
const current = leg.extend({
  basis: z.literal('filed'),
  departed: time,
  route: z.string().trim().max(4096).nullish(),
})
const upcoming = leg.extend({
  callsign: z.string(),
  estimatedDeparture: time,
  state: z.enum(['upcoming', 'due']),
})
const responseSchema = z.object({
  callsign: z.string(),
  moreWithKey: z.unknown().optional(),
  current: current.nullish().catch(null),
  upcoming: z.array(upcoming.nullable().catch(null)).nullish(),
})

// Cache the provider response once per callsign for both lookups. Check access
// and timestamps on every request, even while the response is cached.
type Plans = { data: z.infer<typeof responseSchema>, fetchedAt: string }
const plans = createTtlCache<Plans | null>({ ttlMs: 300_000, maxEntries: 300 })

export function resetPlansForTests() {
  plans.clear()
}

async function fetchPlans(callsign: string, key: string): Promise<Plans | null> {
  const response = await fetch(`https://api.freeflightmap.com/v1/routes/${encodeURIComponent(callsign)}`, {
    headers: {
      'X-API-Key': key,
      Accept: 'application/json',
      'User-Agent': '16BitWeather/1.0 (https://www.16bitweather.co)',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  })
  if (response.status === 404) return null
  if (response.status === 429) throw new ApiError(429, 'Flight plan rate limit reached. Try again later.')
  if (!response.ok) {
    // Keep diagnostics free of the key, callsign, and upstream response body.
    console.warn('[freeflightmap] Route request failed', {
      status: response.status,
      json: response.headers.get('content-type')?.includes('application/json') ?? false,
      challenge: response.headers.get('cf-mitigated') === 'challenge',
    })
    throw new ApiError(502, 'FreeFlightMap lookup unavailable.')
  }
  const data = responseSchema.parse(await response.json())
  if (data.moreWithKey) throw new ApiError(503, 'FreeFlightMap could not authenticate this lookup.')
  return data.callsign === callsign ? { data, fetchedAt: new Date().toISOString() } : null
}

export async function getFlightPlans(callsign: string, options: { registration?: string, bypassCache?: boolean } = {}) {
  const key = process.env.FREEFLIGHTMAP_API_KEY?.trim()
  if (!key) throw new ApiError(503, 'FreeFlightMap is not configured. Enter airports manually or enable Demo mode.')
  try {
    const allowed = options.registration === undefined
      ? await mayShowSchedule(callsign)
      : await mayShowFiling(callsign, options.registration)
    if (!allowed) return null
    const result = await plans.load(callsign, () => fetchPlans(callsign, key), undefined, options.bypassCache)
    if (!result) return null
    const now = Date.now()
    const { current, upcoming } = result.data
    const age = current ? now - Date.parse(current.departed) : Infinity
    const active = current && age >= 0 && age <= 24 * 3600_000 &&
      (!current.estimatedArrival || Date.parse(current.estimatedArrival) > now)
    const next = (upcoming ?? [])
      .filter((plan): plan is NonNullable<typeof plan> => {
        if (!plan || plan.callsign !== callsign) return false
        const start = Date.parse(plan.estimatedDeparture)
        return plan.estimatedArrival ? Date.parse(plan.estimatedArrival) > Math.max(start, now)
          : start >= now - 3600_000
      })
      .sort((a, b) => Date.parse(a.estimatedDeparture) - Date.parse(b.estimatedDeparture))[0]
    return { current: active ? current : null, next, fetchedAt: result.fetchedAt }
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(502, 'Flight plans are temporarily unavailable. Try again later.')
  }
}
