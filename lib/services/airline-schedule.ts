import { z } from 'zod';
import { AIRLINES } from '@/lib/aviation/airlines';
import { flightTimeZones } from '@/lib/aviation/airport-time-zones';
import { createTtlCache } from '@/lib/cache/ttl-cache';

export interface AirlineSchedule {
  departure: string;
  arrival: string;
}

// The real-time flights endpoint includes the timetable alongside the
// estimates. Only the published timestamp with an explicit offset is a baseline.
const endpoint = z.object({
  icao: z.string(), timezone: z.string().nullish(), scheduled: z.iso.datetime({ offset: true }),
});
const row = z.object({
  flight: z.object({ icao: z.string() }),
  flight_status: z.enum(['scheduled', 'active']),
  departure: endpoint,
  arrival: endpoint,
});
const response = z.object({ data: z.array(row.nullable().catch(null)) });
const schedules = createTtlCache<z.infer<typeof response>['data']>({ ttlMs: 60 * 60_000, maxEntries: 250, now: () => Date.now() });

async function fetchSchedule(callsign: string, key: string) {
  const url = new URL('https://api.apilayer.net/aviationstack/v1/flights');
  url.searchParams.set('flight_icao', callsign);
  url.searchParams.set('access_key', key);
  const result = await fetch(url, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2500),
  });
  if (!result.ok) throw new Error('Schedule unavailable');
  return response.parse(await result.json()).data;
}

// APILayer sends airport wall clocks with a literal +00:00 and a separate
// timezone field. Respect explicit nonzero offsets and genuine ISO Z instants.
// Try the offsets on both sides of a DST transition, accepting only a unique
// round trip. This prevents guessing during a skipped or repeated local hour.
function scheduledInstant(point: z.infer<typeof endpoint>, zone: string | null): number | null {
  const wall = Date.parse(point.scheduled);
  if (!point.scheduled.endsWith('+00:00')) return wall;
  if (!zone || !point.timezone) return null;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  function offset(ms: number) {
    const parts = Object.fromEntries(formatter.formatToParts(ms).map(part => [part.type, Number(part.value)]));
    const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    return local - Math.floor(ms / 60_000) * 60_000;
  }
  const candidates = new Set<number>();
  for (const sample of [wall - 86400_000, wall + 86400_000]) {
    const instant = wall - offset(sample);
    if (instant + offset(instant) === wall) candidates.add(instant);
  }
  return candidates.size === 1 ? [...candidates][0] : null;
}

export function canCheckSchedule(callsign: string, origin: string | null, destination: string | null): boolean {
  return !!process.env.AVIATIONSTACK_API_KEY?.trim() && /^[A-Z]{3}\d{1,4}$/.test(callsign)
    && Object.values(AIRLINES).some(airline => airline.icao === callsign.slice(0, 3))
    && /^[A-Z]{4}$/.test(origin ?? '') && /^[A-Z]{4}$/.test(destination ?? '')
    && origin !== 'ZZZZ' && destination !== 'ZZZZ' && origin !== destination;
}

// Only called after FreeFlightMap's privacy and filing checks succeed.
export async function airlineSchedule(
  callsign: string, origin: string | null, destination: string | null, departure: string,
): Promise<AirlineSchedule | undefined> {
  const key = process.env.AVIATIONSTACK_API_KEY?.trim();
  if (!key || !origin || !destination || !canCheckSchedule(callsign, origin, destination)) return;
  const flight = callsign.slice(0, 3) + Number(callsign.slice(3));
  try {
    const rows = await schedules.load(flight, () => fetchSchedule(flight, key)).catch(() => {
      // Avoid repeating an upstream failure on each search. Successful
      // timetables keep the longer cache lifetime.
      return schedules.set(flight, [], 10_000);
    });
    const { departureTimeZone, arrivalTimeZone } = flightTimeZones(origin, destination);
    let match: AirlineSchedule | undefined;
    for (const item of rows) {
      if (!item || item.flight.icao !== flight || item.departure.icao !== origin || item.arrival.icao !== destination) continue;
      const start = scheduledInstant(item.departure, departureTimeZone);
      const end = scheduledInstant(item.arrival, arrivalTimeZone);
      if (start === null || end === null || end <= start || end - start > 86400_000) continue;
      // Allow late departures across midnight, but exclude tomorrow's repeat.
      const offset = Date.parse(departure) - start;
      if (offset >= -90 * 60_000 && offset <= 6 * 3600_000) {
        const candidate = { departure: new Date(start).toISOString(), arrival: new Date(end).toISOString() };
        // A flight can appear twice with the same schedule. Conflicting times are ambiguous.
        if (match && (match.departure !== candidate.departure || match.arrival !== candidate.arrival)) return;
        match = candidate;
      }
    }
    return match;
  } catch {
    // The optional provider must never hide a filing. Its URL contains the key.
    return undefined;
  }
}
