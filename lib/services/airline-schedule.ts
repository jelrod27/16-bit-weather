import { z } from 'zod';
import { AIRLINES, type AirlineData } from '@/lib/aviation/airlines';
import { flightTimeZones } from '@/lib/aviation/airport-time-zones';
import { createWeatherCache } from '@/lib/cache/weather-cache';

export interface AirlineSchedule {
  provider: 'oag' | 'aviationstack';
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
const stackResponse = z.object({ data: z.array(row.nullable().catch(null)) });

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

const oagEndpoint = z.object({
  airport: z.object({ icao: z.string() }),
  date: z.object({ utc: z.iso.date() }),
  time: z.object({ utc: z.iso.time({ precision: -1 }) }),
});
const oagRow = z.object({
  carrier: z.object({ icao: z.string() }),
  flightNumber: z.number().int(),
  flightType: z.literal('Scheduled'),
  serviceSuffix: z.literal('').nullish(),
  departure: oagEndpoint,
  arrival: oagEndpoint,
});
const oagResponse = z.object({
  data: z.array(oagRow.nullable().catch(null)),
  paging: z.object({ totalPages: z.number().max(1) }).optional(),
});

const timetable = z.object({
  rows: z.array(z.object({
    origin: z.string(), destination: z.string(), start: z.number(), end: z.number(),
  })),
  retryAt: z.number().optional(),
});
type Timetable = z.infer<typeof timetable>;
const hour = 3600_000;
const lateWindow = 6 * hour;
const earlyWindow = 90 * 60_000;

// Share only the public timetable. Flight positions, filings, privacy decisions,
// response headers and provider credentials never enter either cache.
function scheduleCache(name: string, ttlMs: number) {
  return createWeatherCache<Timetable>({
    name, ttlMs, maxEntries: 250,
    usable: value => timetable.safeParse(value).success && (value.retryAt === undefined || Date.now() < value.retryAt),
  });
}
const caches = {
  oag: scheduleCache('aviation-oag-v1', 6 * hour),
  aviationstack: scheduleCache('aviation-stack-v1', hour),
};

async function fetchOag(
  airline: AirlineData, number: number, dates: string, key: string, signal: AbortSignal,
): Promise<Timetable['rows']> {
  const url = new URL('https://api.oag.com/flight-instances/');
  url.search = new URLSearchParams({
    version: 'v2', CodeType: 'IATA', CarrierCode: airline.iata, FlightNumber: String(number),
    DepartureDateTime: dates, Codeshare: 'Operating', FlightType: 'Scheduled',
  }).toString();
  const result = await fetch(url, {
    headers: { 'Subscription-Key': key }, redirect: 'error', cache: 'no-store', signal,
  });
  if (!result.ok) throw new Error('Schedule unavailable');
  const { data } = oagResponse.parse(await result.json());
  const instant = (point: z.infer<typeof oagEndpoint>) => Date.parse(point.date.utc + 'T' + point.time.utc + 'Z');
  return data.flatMap(item => {
    if (!item || item.carrier.icao !== airline.icao || item.flightNumber !== number) return [];
    return [{
      origin: item.departure.airport.icao, destination: item.arrival.airport.icao,
      start: instant(item.departure), end: instant(item.arrival),
    }];
  });
}

async function fetchAviationstack(flight: string, key: string, signal: AbortSignal): Promise<Timetable['rows']> {
  const url = new URL('https://api.apilayer.net/aviationstack/v1/flights');
  url.searchParams.set('flight_icao', flight);
  url.searchParams.set('access_key', key);
  const result = await fetch(url, { redirect: 'error', cache: 'no-store', signal });
  if (!result.ok) throw new Error('Schedule unavailable');
  const { data } = stackResponse.parse(await result.json());
  return data.flatMap(item => {
    if (!item || item.flight.icao !== flight) return [];
    const origin = item.departure.icao;
    const destination = item.arrival.icao;
    const zones = flightTimeZones(origin, destination);
    const start = scheduledInstant(item.departure, zones.departureTimeZone);
    const end = scheduledInstant(item.arrival, zones.arrivalTimeZone);
    return start === null || end === null ? [] : [{ origin, destination, start, end }];
  });
}

interface Leg {
  origin: string;
  destination: string;
  departed: number;
}

async function lookup(
  provider: AirlineSchedule['provider'], cacheKey: string, deadline: number,
  fetchRows: (signal: AbortSignal) => Promise<Timetable['rows']>,
  { origin, destination, departed }: Leg,
): Promise<AirlineSchedule | undefined> {
  const { rows } = await caches[provider].load(cacheKey, async () => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('Schedule deadline reached');
    try {
      const rows = await fetchRows(AbortSignal.timeout(remaining));
      return rows.length ? { rows } : { rows, retryAt: Date.now() + 5 * 60_000 };
    } catch {
      // Briefly coalesce failures too, without retaining a provider URL or body.
      return { rows: [], retryAt: Date.now() + 10_000 };
    }
  });
  let match: AirlineSchedule | undefined;
  for (const item of rows) {
    if (item.origin !== origin || item.destination !== destination) continue;
    const { start, end } = item;
    if (end <= start || end - start > 24 * hour || departed - start < -earlyWindow || departed - start > lateWindow) continue;
    const candidate = { provider, departure: new Date(start).toISOString(), arrival: new Date(end).toISOString() };
    if (match && (match.departure !== candidate.departure || match.arrival !== candidate.arrival)) return;
    match = candidate;
  }
  return match;
}

function scheduleRequest(callsign: string, origin: string | null, destination: string | null) {
  if (!origin || !destination || !/^[A-Z]{4}$/.test(origin) || !/^[A-Z]{4}$/.test(destination)
    || origin === 'ZZZZ' || destination === 'ZZZZ' || origin === destination) return;
  if (!/^[A-Z]{3}\d{1,4}$/.test(callsign)) return;
  const airline = Object.values(AIRLINES).find(item => item.icao === callsign.slice(0, 3));
  const number = Number(callsign.slice(3));
  if (!airline || !number) return;

  const oag = process.env.OAG_API_KEY?.trim();
  const stack = process.env.AVIATIONSTACK_API_KEY?.trim();
  const { departureTimeZone } = flightTimeZones(origin, destination);
  if (!stack && !(oag && departureTimeZone)) return;
  return { airline, number, oag, stack, departureTimeZone };
}

export function canCheckSchedule(callsign: string, origin: string | null, destination: string | null): boolean {
  return !!scheduleRequest(callsign, origin, destination);
}

// Only called after FreeFlightMap's privacy and filing checks succeed.
export async function airlineSchedule(
  callsign: string, origin: string | null, destination: string | null, departure: string,
): Promise<AirlineSchedule | undefined> {
  const request = scheduleRequest(callsign, origin, destination);
  const departed = Date.parse(departure);
  if (!request || !origin || !destination || !Number.isFinite(departed)) return;
  const { airline, number, oag, stack, departureTimeZone } = request;
  const leg = { origin, destination, departed };
  const flight = airline.icao + number;
  // Both providers share the original lookup budget. Reserve time for fallback.
  const deadline = Date.now() + 2500;
  if (oag && departureTimeZone) {
    // OAG filters by origin-local calendar date. Include the adjacent date
    // only when an early or delayed departure could cross midnight.
    const calendar = new Intl.DateTimeFormat('sv-SE', {
      timeZone: departureTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const first = calendar.format(departed - lateWindow);
    const last = calendar.format(departed + earlyWindow);
    const dates = first === last ? first : first + '/' + last;
    const match = await lookup('oag', flight + '/' + dates, deadline - (stack ? 1000 : 0),
      signal => fetchOag(airline, number, dates, oag, signal), leg).catch(() => undefined);
    if (match) return match;
  }
  if (!stack || Date.now() >= deadline) return;
  return lookup('aviationstack', flight, deadline,
    signal => fetchAviationstack(flight, stack, signal), leg).catch(() => undefined);
}
