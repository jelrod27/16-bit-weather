import { z } from 'zod'
import { createTtlCache } from '@/lib/cache/ttl-cache'
import { getAircraftByCallsign } from './aircraft-providers'
import type { Aircraft } from './aircraft-types'

// The independent ADS-B feeds are not guaranteed to apply the same filter
// as FreeFlightMap. Check both sources before combining them on the map.
const lists = createTtlCache<Set<string>>({ ttlMs: 3600_000, maxEntries: 1 })
const repo = 'Jxck-S/FAA-LADD-Archive'
const revision = z.object({
  sha: z.string().regex(/^[a-f0-9]{40}$/),
  commit: z.object({ author: z.object({ date: z.iso.datetime() }) }),
})

function normalize(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

async function get(url: string): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 3600 } })
  if (!response.ok) throw new Error('Aircraft privacy filter unavailable')
  return response
}

async function loadList(): Promise<Set<string>> {
  const response = await get(`https://api.github.com/repos/${repo}/commits?path=industry_filter.txt&per_page=1`)
  const { sha, commit } = revision.parse((await response.json())[0])
  const age = Date.now() - Date.parse(commit.author.date)
  if (age < 0 || age > 10 * 86400_000) throw new Error('Aircraft privacy filter out of date')
  const file = await get(`https://raw.githubusercontent.com/${repo}/${sha}/industry_filter.txt`)
  const names = new Set((await file.text()).split(/\r?\n/).map(normalize).filter(Boolean))
  if (names.size < 70000) throw new Error('Incomplete aircraft privacy filter')
  return names
}

export function withheld(names: Set<string>, callsign: string | null, registration: string | null): boolean {
  const tail = normalize(registration ?? '')
  return !tail || names.has(tail) || withheldCallsign(names, callsign ?? '')
}

function withheldCallsign(names: Set<string>, callsign: string): boolean {
  const id = normalize(callsign)
  return names.has(id) || names.has(id.replace(/^LN(?=\d)/, 'N'))
    || names.has(id.replace(/^([A-Z]+)0+(?=\d)/, '$1'))
}

export async function publicAircraft(aircraft: Aircraft[]): Promise<Aircraft[]> {
  if (!process.env.FREEFLIGHTMAP_API_KEY?.trim() || !aircraft.length) return aircraft
  const names = await lists.load('industry', loadList)
  return aircraft.filter(a => !withheld(names, a.callsign, a.registration))
}

export async function mayShowFiling(callsign: string): Promise<boolean> {
  // A plan is keyed only by callsign. Every exact match from the live feed
  // must be public, even when the flight plan itself is already cached.
  const { aircraft } = await getAircraftByCallsign(callsign)
  const matches = aircraft.filter(a => a.callsign === callsign)
  if (!matches.length) return false
  const names = await lists.load('industry', loadList)
  return matches.every(a => !withheld(names, callsign, a.registration))
}

// Flight-number searches have no associated ADS-B registration.
export async function mayShowSchedule(callsign: string): Promise<boolean> {
  return !withheldCallsign(await lists.load('industry', loadList), callsign)
}
