/**
 * 16-Bit Weather Platform - Flight Lookup Service
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Flight-number lookup from current and upcoming filings. Synthetic
 * routes are reserved for explicit demo requests.
 */

import { flightTimeZones, type FlightTimeZones } from '@/lib/aviation/airport-time-zones';
import { AIRLINES, type AirlineData } from '@/lib/aviation/airlines';
import { createTtlCache } from '@/lib/cache/ttl-cache';
import { findNasrAirport } from '@/lib/aviation/nasr';
import { findAirportByCode } from '@/lib/data/major-us-airports';
import { airlineSchedule, type AirlineSchedule } from './airline-schedule';
import { getFlightPlans, resetPlansForTests } from './freeflightmap';

export { AIRLINES, type AirlineData };

export interface AirportData {
  icao: string;
  iata: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
}

export type FlightStatus = 'scheduled' | 'due' | 'active';

export interface LivePosition {
  lat: number;
  lon: number;
  altitudeFt: number | null;
  velocityKt: number | null;
  headingDeg: number | null;
  onGround: boolean;
  fetchedAt: number;
}

export interface FlightLookupResult extends FlightTimeZones {
  flightNumber: string;
  airline: AirlineData;
  departure: AirportData;
  arrival: AirportData;
  status: FlightStatus;
  livePosition?: LivePosition;
  /** Source of the filing. The optional timetable identifies its own provider. */
  source: 'freeflightmap' | 'mock';
  schedule?: AirlineSchedule;
  departed?: string;
  estimatedDeparture?: string;
  estimatedArrival?: string;
  fetchedAt?: string;
  /** True when route data is synthesized rather than from a live provider. */
  mock: boolean;
}

export const AIRPORTS: Record<string, AirportData> = {
  LAX: { icao: 'KLAX', iata: 'LAX', name: 'Los Angeles International', city: 'Los Angeles', lat: 33.9425, lon: -118.408 },
  JFK: { icao: 'KJFK', iata: 'JFK', name: 'John F Kennedy International', city: 'New York', lat: 40.6413, lon: -73.7781 },
  ORD: { icao: 'KORD', iata: 'ORD', name: "O'Hare International", city: 'Chicago', lat: 41.9742, lon: -87.9073 },
  SFO: { icao: 'KSFO', iata: 'SFO', name: 'San Francisco International', city: 'San Francisco', lat: 37.6213, lon: -122.379 },
  DFW: { icao: 'KDFW', iata: 'DFW', name: 'Dallas/Fort Worth International', city: 'Dallas', lat: 32.8998, lon: -97.0403 },
  DEN: { icao: 'KDEN', iata: 'DEN', name: 'Denver International', city: 'Denver', lat: 39.8561, lon: -104.6737 },
  ATL: { icao: 'KATL', iata: 'ATL', name: 'Hartsfield-Jackson Atlanta International', city: 'Atlanta', lat: 33.6407, lon: -84.4277 },
  SEA: { icao: 'KSEA', iata: 'SEA', name: 'Seattle-Tacoma International', city: 'Seattle', lat: 47.4502, lon: -122.3088 },
  MIA: { icao: 'KMIA', iata: 'MIA', name: 'Miami International', city: 'Miami', lat: 25.7959, lon: -80.2870 },
  BOS: { icao: 'KBOS', iata: 'BOS', name: 'Logan International', city: 'Boston', lat: 42.3656, lon: -71.0096 },
  PHX: { icao: 'KPHX', iata: 'PHX', name: 'Phoenix Sky Harbor International', city: 'Phoenix', lat: 33.4373, lon: -112.0078 },
  LAS: { icao: 'KLAS', iata: 'LAS', name: 'Harry Reid International', city: 'Las Vegas', lat: 36.0840, lon: -115.1537 },
  MSP: { icao: 'KMSP', iata: 'MSP', name: 'Minneapolis-Saint Paul International', city: 'Minneapolis', lat: 44.8848, lon: -93.2223 },
  DTW: { icao: 'KDTW', iata: 'DTW', name: 'Detroit Metropolitan Wayne County', city: 'Detroit', lat: 42.2162, lon: -83.3554 },
  EWR: { icao: 'KEWR', iata: 'EWR', name: 'Newark Liberty International', city: 'Newark', lat: 40.6895, lon: -74.1745 },
  IAH: { icao: 'KIAH', iata: 'IAH', name: 'George Bush Intercontinental', city: 'Houston', lat: 29.9902, lon: -95.3368 },
  SAN: { icao: 'KSAN', iata: 'SAN', name: 'San Diego International', city: 'San Diego', lat: 32.7338, lon: -117.1933 },
  HNL: { icao: 'PHNL', iata: 'HNL', name: 'Daniel K. Inouye International', city: 'Honolulu', lat: 21.3187, lon: -157.9225 },
  MCO: { icao: 'KMCO', iata: 'MCO', name: 'Orlando International', city: 'Orlando', lat: 28.4312, lon: -81.3081 },
  CLT: { icao: 'KCLT', iata: 'CLT', name: 'Charlotte Douglas International', city: 'Charlotte', lat: 35.2144, lon: -80.9473 },
};

export async function resolveAirport(code: string): Promise<AirportData | null> {
  const airport = await findNasrAirport(code);
  if (!airport) return null;
  const hub = findAirportByCode(airport.icao);
  // A local FAA identifier is not necessarily an IATA code.
  return {
    ...airport,
    name: hub?.name ?? airport.name,
    city: hub?.city ?? airport.city,
    iata: hub?.iata ?? '',
  };
}

export interface ParsedFlightNumber {
  airlineCode: string;
  flightNum: string;
}

export function parseFlightNumber(input: string): ParsedFlightNumber | null {
  const cleaned = input.replace(/\s+/g, '').toUpperCase();
  const match = cleaned.match(/^([A-Z]{2,3}|B6|F9|G4)(\d{1,4})$/);
  if (!match) return null;
  const airlineCode = match[1].length === 3
    ? Object.values(AIRLINES).find(airline => airline.icao === match[1])?.iata
    : match[1];
  return airlineCode ? { airlineCode, flightNum: String(Number(match[2])) } : null;
}

const POSITION_TTL_MS = 60 * 1000; // 1 minute

const positionCache = createTtlCache<LivePosition>({ ttlMs: POSITION_TTL_MS });

/** Test helper — clears all cached state. */
export function _resetCacheForTests(): void {
  resetPlansForTests();
  positionCache.clear();
}

interface MockRoute {
  departure: string;
  arrival: string;
}

const MOCK_ROUTES: Record<string, MockRoute> = {
  AA1: { departure: 'JFK', arrival: 'LAX' },
  AA100: { departure: 'JFK', arrival: 'LAX' },
  AA123: { departure: 'LAX', arrival: 'JFK' },
  AA175: { departure: 'DFW', arrival: 'ORD' },
  AA200: { departure: 'MIA', arrival: 'JFK' },
  AA234: { departure: 'ORD', arrival: 'DFW' },
  AA300: { departure: 'LAX', arrival: 'MIA' },
  AA456: { departure: 'DFW', arrival: 'LAX' },
  AA500: { departure: 'JFK', arrival: 'MIA' },
  AA789: { departure: 'PHX', arrival: 'DFW' },
  UA1: { departure: 'SFO', arrival: 'EWR' },
  UA100: { departure: 'EWR', arrival: 'SFO' },
  UA123: { departure: 'ORD', arrival: 'DEN' },
  UA234: { departure: 'SFO', arrival: 'ORD' },
  UA456: { departure: 'SFO', arrival: 'ORD' },
  UA500: { departure: 'DEN', arrival: 'SFO' },
  UA789: { departure: 'IAH', arrival: 'DEN' },
  DL1: { departure: 'JFK', arrival: 'LAX' },
  DL100: { departure: 'ATL', arrival: 'LAX' },
  DL123: { departure: 'JFK', arrival: 'ATL' },
  DL234: { departure: 'ATL', arrival: 'JFK' },
  DL456: { departure: 'MSP', arrival: 'ATL' },
  DL500: { departure: 'DTW', arrival: 'ATL' },
  DL789: { departure: 'SEA', arrival: 'ATL' },
  WN1: { departure: 'LAS', arrival: 'PHX' },
  WN100: { departure: 'DEN', arrival: 'LAS' },
  WN123: { departure: 'LAX', arrival: 'LAS' },
  WN456: { departure: 'PHX', arrival: 'DEN' },
  WN789: { departure: 'ORD', arrival: 'DEN' },
  B6100: { departure: 'JFK', arrival: 'BOS' },
  B6123: { departure: 'BOS', arrival: 'JFK' },
  B6456: { departure: 'JFK', arrival: 'MCO' },
  B6789: { departure: 'BOS', arrival: 'MCO' },
  AS100: { departure: 'SEA', arrival: 'LAX' },
  AS123: { departure: 'SEA', arrival: 'SFO' },
  AS456: { departure: 'LAX', arrival: 'SEA' },
  HA100: { departure: 'HNL', arrival: 'LAX' },
  HA123: { departure: 'HNL', arrival: 'SFO' },
  HA456: { departure: 'LAX', arrival: 'HNL' },
};

function generateMockRoute(flightNum: string): MockRoute {
  const num = parseInt(flightNum, 10);
  const keys = Object.keys(AIRPORTS);
  const depIndex = num % keys.length;
  let arrIndex = (num * 7 + 3) % keys.length;
  if (arrIndex === depIndex) arrIndex = (arrIndex + 1) % keys.length;
  return { departure: keys[depIndex], arrival: keys[arrIndex] };
}

function demoFlight(airline: AirlineData, flightNum: string): FlightLookupResult {
  const flightNumber = airline.iata + flightNum;
  const route = MOCK_ROUTES[flightNumber] ?? generateMockRoute(flightNum);
  return {
    flightNumber,
    airline,
    departure: AIRPORTS[route.departure],
    arrival: AIRPORTS[route.arrival],
    status: 'scheduled',
    source: 'mock',
    mock: true,
  };
}

// State vector tuple per https://openskynetwork.github.io/opensky-api/rest.html
// 0: icao24, 1: callsign, 2: origin_country, 3: time_position, 4: last_contact,
// 5: longitude, 6: latitude, 7: baro_altitude, 8: on_ground, 9: velocity,
// 10: true_track, 11: vertical_rate, 12: sensors, 13: geo_altitude
type OpenSkyStateVector = readonly unknown[];

interface OpenSkyResponse {
  time: number;
  states: OpenSkyStateVector[] | null;
}

const OPENSKY_BASE_URL = 'https://opensky-network.org/api/states/all';

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

export async function fetchLivePosition(
  airlineIcao: string,
  flightNum: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<LivePosition | null> {
  if (!fetchImpl) return null;

  // Callsigns are typically ICAO airline + flight number, padded with spaces.
  const callsignPrefix = `${airlineIcao}${flightNum}`.toUpperCase();
  const cacheKey = `pos:${callsignPrefix}`;
  const cached = positionCache.get(cacheKey);
  if (cached) return cached;

  const username = process.env.OPENSKY_USERNAME;
  const password = process.env.OPENSKY_PASSWORD;
  const headers: Record<string, string> = {};
  if (username && password) {
    headers.Authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  }

  let json: OpenSkyResponse;
  try {
    const res = await fetchImpl(OPENSKY_BASE_URL, { headers });
    if (!res.ok) return null;
    json = (await res.json()) as OpenSkyResponse;
  } catch (err) {
    console.warn('[flight-lookup] OpenSky fetch failed:', err);
    return null;
  }

  if (!json.states) return null;

  const match = json.states.find((s) => {
    const callsign = asString(s[1])?.trim().toUpperCase();
    return callsign === callsignPrefix;
  });
  if (!match) return null;

  const lon = asNumber(match[5]);
  const lat = asNumber(match[6]);
  if (lat === null || lon === null) return null;

  const altMeters = asNumber(match[13]) ?? asNumber(match[7]);
  const velocityMs = asNumber(match[9]);
  const heading = asNumber(match[10]);
  const onGround = Boolean(match[8]);

  const position: LivePosition = {
    lat,
    lon,
    altitudeFt: altMeters !== null ? Math.round(altMeters * 3.28084) : null,
    velocityKt: velocityMs !== null ? Math.round(velocityMs * 1.94384) : null,
    headingDeg: heading,
    onGround,
    fetchedAt: Date.now(),
  };

  positionCache.set(cacheKey, position);
  return position;
}

export interface LookupOptions {
  /** Include time spent in the API rate limiter in the lookup budget. */
  startedAt?: number;
  /** Optional position enrichment for callers with a separate position feed. */
  includeLivePosition?: boolean;
  /** When true, ignore cache for this lookup. */
  bypassCache?: boolean;
  /**
   * When true, skip real providers and return mock data directly. Used by the
   * user-facing "Demo mode" toggle so screenshots/demos don't burn quota.
   */
  forceMock?: boolean;
}

export type LookupErrorCode =
  | 'INVALID_FLIGHT_NUMBER'
  | 'UNKNOWN_AIRLINE'
  | 'FLIGHT_NOT_FOUND';

export interface LookupError {
  code: LookupErrorCode;
  message: string;
}

export type LookupOutcome =
  | { ok: true; result: FlightLookupResult }
  | { ok: false; error: LookupError };

export async function lookupFlight(
  rawFlightNumber: string,
  options: LookupOptions = {},
): Promise<LookupOutcome> {
  const startedAt = options.startedAt ?? Date.now();
  const parsed = parseFlightNumber(rawFlightNumber);
  if (!parsed) {
    return {
      ok: false,
      error: {
        code: 'INVALID_FLIGHT_NUMBER',
        message:
          'Invalid flight number format. Use airline code + number (e.g., AA123, UA456).',
      },
    };
  }

  const { airlineCode, flightNum } = parsed;
  if (!AIRLINES[airlineCode]) {
    return {
      ok: false,
      error: {
        code: 'UNKNOWN_AIRLINE',
        message: `Unknown airline code: ${airlineCode}. Supported airlines: ${Object.keys(AIRLINES).join(', ')}.`,
      },
    };
  }

  const airline = AIRLINES[airlineCode];
  if (options.forceMock) return { ok: true, result: demoFlight(airline, flightNum) };

  const plans = await getFlightPlans(airline.icao + flightNum, { purpose: 'schedule', bypassCache: options.bypassCache });
  const leg = plans?.current ?? plans?.next;
  if (!leg) {
    return {
      ok: false,
      error: {
        code: 'FLIGHT_NOT_FOUND',
        message: 'No current or upcoming filed plan found. Check the operating flight number or enter airports manually.',
      },
    };
  }

  const [departure, arrival] = await Promise.all([
    resolveAirport(leg.departure),
    resolveAirport(leg.destination),
  ]);
  if (!departure || !arrival || departure.icao === arrival.icao) {
    return {
      ok: false,
      error: {
        code: 'FLIGHT_NOT_FOUND',
        message: `The filed route ${leg.departure} to ${leg.destination} needs two distinct airports in the FAA database.`,
      },
    };
  }

  const result: FlightLookupResult = {
    flightNumber: airlineCode + flightNum,
    airline, departure, arrival,
    ...flightTimeZones(departure.icao, arrival.icao),
    // The browser aborts at 15s. Reserve 2.5s for the provider and 1.5s
    // for transit, returning the filing alone when the lookup is already slow.
    schedule: Date.now() - startedAt < 11_000
      ? await airlineSchedule(airline.icao + flightNum, departure.icao, arrival.icao,
          'departed' in leg ? leg.departed : leg.estimatedDeparture)
      : undefined,
    source: 'freeflightmap',
    mock: false,
    fetchedAt: plans?.fetchedAt,
    estimatedArrival: leg.estimatedArrival ?? undefined,
    ...('departed' in leg
      ? { status: 'active', departed: leg.departed }
      : {
          status: leg.state === 'due' || Date.parse(leg.estimatedDeparture) <= Date.now() ? 'due' : 'scheduled',
          estimatedDeparture: leg.estimatedDeparture,
        }),
  };
  if (options.includeLivePosition && result.status === 'active') {
    const position = await fetchLivePosition(airline.icao, flightNum).catch(() => null);
    if (position) result.livePosition = position;
  }
  return { ok: true, result };
}
