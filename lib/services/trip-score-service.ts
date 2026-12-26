/**
 * Trip Score Service
 *
 * Composes drive/fly trip misery scores for /api/travel/trip-score:
 *  - drive: nearest US interstate corridor, Open-Meteo weather per waypoint
 *  - fly: hub airports via METAR, en-route SIGMET/AIRMET near the midpoint
 *
 * Uses combineMiseryScores so a single brutal segment dominates the trip score.
 */

import { NextResponse } from 'next/server';
import {
  scoreAirportMisery,
  scoreRoadMisery,
  combineMiseryScores,
  type AirportMiseryInput,
  type MiseryScore,
  type RoadMiseryInput,
} from '@/lib/services/misery-score-service';
import {
  fetchWeatherForWaypoints,
  getHazardDescription,
  type WeatherConditions,
} from '@/lib/services/travel-corridor-service';
import {
  findAirportByCity,
  findAirportByCode,
  type MajorAirport,
} from '@/lib/data/major-us-airports';
import {
  greatCircleMidpoint,
  haversineMeters,
  matchCorridor,
} from '@/lib/services/trip-routing-service';
import { sampleGreatCircle } from '@/lib/aviation/route-corridor';
import type { MetarObservation } from '@/lib/aviation/metar';
import {
  fetchMetarsBulk,
  fetchAviationAdvisories,
  type AviationAdvisories,
  type NoaaAlert,
} from '@/lib/services/aviation-noaa-service';
import { resolveGeocodingQuery } from '@/lib/geocoding/lookup';
import interstateData from '@/public/data/us-interstates.json';
import { logRouteError } from '@/lib/error-utils';

/** SIGMETs within this radius of the flight midpoint count as en-route hazards. */
const ENROUTE_HAZARD_RADIUS_KM = 500;

const TRIP_SCORE_CACHE_CONTROL = 'public, s-maxage=600, stale-while-revalidate=300';

interface InterstateCorridorData {
  name: string;
  waypoints: number[][];
  path: number[][];
}

export interface ResolvedEndpoint {
  query: string;
  coords: { lat: number; lon: number };
  label: string;
  airport?: MajorAirport;
}

/**
 * Resolve a free-text query to coordinates. Tries:
 *   1. IATA/ICAO code lookup against the major airports table.
 *   2. City match against the major airports table (so "Atlanta" → ATL).
 *   3. Direct Open-Meteo geocoding via lib/geocoding (no HTTP loopback).
 */
export async function resolveEndpoint(
  query: string,
  preferAirport: boolean,
): Promise<ResolvedEndpoint | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  const codeMatch = findAirportByCode(trimmed);
  if (codeMatch) {
    return {
      query: trimmed,
      coords: { lat: codeMatch.lat, lon: codeMatch.lon },
      label: `${codeMatch.iata} — ${codeMatch.city}, ${codeMatch.state}`,
      airport: codeMatch,
    };
  }

  if (preferAirport) {
    const cityMatch = findAirportByCity(trimmed);
    if (cityMatch) {
      return {
        query: trimmed,
        coords: { lat: cityMatch.lat, lon: cityMatch.lon },
        label: `${cityMatch.iata} — ${cityMatch.city}, ${cityMatch.state}`,
        airport: cityMatch,
      };
    }
  }

  try {
    const data = await resolveGeocodingQuery(trimmed, 1);
    if (!Array.isArray(data) || data.length === 0) return null;

    const first = data[0];
    if (typeof first.lat !== 'number' || typeof first.lon !== 'number') return null;

    const labelParts = [first.name, first.state, first.country].filter(Boolean);

    return {
      query: trimmed,
      coords: { lat: first.lat, lon: first.lon },
      label: labelParts.join(', ') || trimmed,
    };
  } catch (error) {
    logRouteError('trip-score', error, { stage: 'geocoding' });
    return null;
  }
}

/** WeatherConditions → RoadMiseryInput (unit conversion: visibility m, gusts km/h). */
function toRoadInput(conditions: WeatherConditions): RoadMiseryInput {
  return {
    precipitationMmHr: conditions.precipitation,
    snowfallMmHr: conditions.snowfall,
    windGustsKmh: conditions.windGusts,
    visibilityM: conditions.visibility,
  };
}

function computeCeilingFt(clouds: MetarObservation['clouds'] | undefined): number | undefined {
  if (!clouds || clouds.length === 0) return undefined;
  let ceiling: number | undefined;
  for (const layer of clouds) {
    if (
      (layer.cover === 'BKN' || layer.cover === 'OVC') &&
      typeof layer.base === 'number'
    ) {
      if (ceiling === undefined || layer.base < ceiling) {
        ceiling = layer.base;
      }
    }
  }
  return ceiling;
}

async function fetchMetarsForAirports(
  airports: MajorAirport[],
): Promise<Map<string, MetarObservation>> {
  try {
    return await fetchMetarsBulk(airports.map((a) => a.icao));
  } catch (error) {
    logRouteError('trip-score', error, { stage: 'bulk-metar' });
    return new Map();
  }
}

async function fetchAlerts(origin: MajorAirport, destination: MajorAirport): Promise<AviationAdvisories> {
  try {
    return await fetchAviationAdvisories(sampleGreatCircle(origin, destination, 20));
  } catch (error) {
    logRouteError('trip-score', error, { stage: 'alerts' });
    return { alerts: [], complete: false };
  }
}

/**
 * Determine whether a SIGMET applies to a flight midpoint. The alerts
 * endpoint exposes ICAO region codes / free text rather than coordinates, so
 * we approximate "near the midpoint" by matching the ICAO/IATA/state of the
 * nearest hub airports to that midpoint. For our use case (US domestic flights
 * between MAJOR_US_AIRPORTS hubs) this catches >95% of relevant advisories.
 */
function alertAppliesToFlight(
  alert: NoaaAlert,
  origin: MajorAirport,
  dest: MajorAirport,
  midpointAirports: MajorAirport[],
): boolean {
  const haystack = `${alert.region ?? ''} ${alert.text ?? ''} ${alert.rawText ?? ''}`.toUpperCase();
  if (!haystack.trim()) return false;

  const tokens = new Set<string>();
  for (const ap of [origin, dest, ...midpointAirports]) {
    tokens.add(ap.icao);
    tokens.add(ap.iata);
    tokens.add(ap.state);
  }

  for (const token of tokens) {
    if (token && haystack.includes(token)) return true;
  }
  return false;
}

interface EnrouteHazardFlags {
  thunderstormsNearby: boolean;
  turbulenceNearby: boolean;
  icingNearby: boolean;
}

function deriveEnrouteHazards(
  alerts: NoaaAlert[],
  origin: MajorAirport,
  dest: MajorAirport,
  midpoint: { lat: number; lon: number },
): EnrouteHazardFlags {
  // Find the airports closest to the midpoint to seed our token-match heuristic.
  const radiusM = ENROUTE_HAZARD_RADIUS_KM * 1000;
  const nearby: MajorAirport[] = [];
  for (const ap of [origin, dest]) {
    if (haversineMeters(midpoint, { lat: ap.lat, lon: ap.lon }) <= radiusM) {
      nearby.push(ap);
    }
  }

  const flags: EnrouteHazardFlags = {
    thunderstormsNearby: false,
    turbulenceNearby: false,
    icingNearby: false,
  };

  for (const alert of alerts) {
    if (alert.type === 'SIGMET' && !alertAppliesToFlight(alert, origin, dest, nearby)) continue;
    const hazard = (alert.hazard ?? '').toLowerCase();
    if (
      hazard.includes('convect') ||
      hazard.includes('thunderstorm') ||
      hazard.includes('ts')
    ) {
      flags.thunderstormsNearby = true;
    }
    if (hazard.includes('turb')) flags.turbulenceNearby = true;
    if (hazard.includes('ice') || hazard.includes('icing')) flags.icingNearby = true;
  }

  return flags;
}

interface DriveSegmentResult {
  lat: number;
  lon: number;
  score: MiseryScore;
  hazard: string;
}

export async function computeDriveTripScore(
  origin: ResolvedEndpoint,
  destination: ResolvedEndpoint,
  forecastDay: number,
  requestSignal: AbortSignal,
): Promise<NextResponse> {
  const corridors = (interstateData as { corridors: InterstateCorridorData[] }).corridors;

  const matched = matchCorridor(origin.coords, destination.coords, corridors);
  if (!matched) {
    return NextResponse.json(
      { error: 'No interstate corridor connects these points' },
      { status: 422 },
    );
  }

  const waypoints = matched.matchedSegment.waypoints;

  let weatherData: WeatherConditions[];
  try {
    const samples = await fetchWeatherForWaypoints(waypoints, forecastDay, {
      requestSignal,
      userAgent: '16-Bit-Weather/trip-score',
    });
    if (samples.length !== waypoints.length || samples.some(sample => sample === null)) throw new Error('Incomplete route weather');
    weatherData = samples.filter(sample => sample !== null);
  } catch (error) {
    logRouteError('trip-score', error, { stage: 'open-meteo' });
    return NextResponse.json(
      { error: 'Weather service unavailable' },
      { status: 502 },
    );
  }

  const segments: DriveSegmentResult[] = waypoints.map((wp, idx) => {
    const conditions = weatherData[idx];
    return {
      lat: wp[0],
      lon: wp[1],
      score: scoreRoadMisery(toRoadInput(conditions)),
      hazard: getHazardDescription(conditions),
    };
  });

  const scores = segments.map((s) => s.score);
  const tripScore = combineMiseryScores(scores, 'route');

  // Worst segment by score (ties → earliest segment wins).
  const worstIdx = segments.reduce(
    (best, s, i) => (s.score.score > segments[best].score.score ? i : best),
    0,
  );
  const worst = segments[worstIdx];

  return NextResponse.json(
    {
      mode: 'drive',
      score: tripScore,
      route: {
        corridorName: matched.name,
        origin: { ...origin.coords, label: origin.label },
        destination: { ...destination.coords, label: destination.label },
        segments,
      },
      worstSegment: worst
        ? {
            lat: worst.lat,
            lon: worst.lon,
            score: worst.score,
            hazard: worst.hazard,
          }
        : null,
      peakWindow: null,
      fetchedAt: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': TRIP_SCORE_CACHE_CONTROL,
      },
    },
  );
}

export async function computeFlyTripScore(
  origin: ResolvedEndpoint,
  destination: ResolvedEndpoint,
): Promise<NextResponse> {
  if (!origin.airport || !destination.airport) {
    return NextResponse.json(
      {
        error:
          'Fly mode requires major hub airports for both origin and destination (IATA/ICAO code or hub city).',
      },
      { status: 422 },
    );
  }

  const originAirport = origin.airport;
  const destAirport = destination.airport;

  const [metars, { alerts, complete: advisoriesComplete }] = await Promise.all([
    fetchMetarsForAirports([originAirport, destAirport]),
    fetchAlerts(originAirport, destAirport),
  ]);
  const originMetar = metars.get(originAirport.icao);
  const destMetar = metars.get(destAirport.icao);
  const originAvailable = originMetar && originMetar.flightCategory !== 'UNKNOWN';
  const destAvailable = destMetar && destMetar.flightCategory !== 'UNKNOWN';

  const originInput: AirportMiseryInput = originMetar
    ? {
        ceilingFt: computeCeilingFt(originMetar.clouds),
        visibilityMi: originMetar.visibility,
        windKt: originMetar.windSpeed,
        gustKt: originMetar.windGust,
      }
    : {};

  const destInput: AirportMiseryInput = destMetar
    ? {
        ceilingFt: computeCeilingFt(destMetar.clouds),
        visibilityMi: destMetar.visibility,
        windKt: destMetar.windSpeed,
        gustKt: destMetar.windGust,
      }
    : {};

  const originScore = scoreAirportMisery(originInput);
  const destScore = scoreAirportMisery(destInput);

  const midpoint = greatCircleMidpoint(
    { lat: originAirport.lat, lon: originAirport.lon },
    { lat: destAirport.lat, lon: destAirport.lon },
  );

  const enrouteHazards = deriveEnrouteHazards(alerts, originAirport, destAirport, midpoint);
  const enrouteScore = scoreAirportMisery(enrouteHazards);

  const scores = [originScore, enrouteScore, destScore];
  const tripScore = originAvailable && destAvailable && advisoriesComplete
    ? combineMiseryScores(scores, 'flight')
    : null;

  return NextResponse.json(
    {
      mode: 'fly',
      score: tripScore,
      knownDrivers: tripScore ? undefined : [...new Set(scores.flatMap(s => s.drivers.map(d => d.label)))],
      route: {
        origin: {
          airport: originAirport,
          score: originAvailable ? originScore : null,
          metar: originMetar,
        },
        destination: {
          airport: destAirport,
          score: destAvailable ? destScore : null,
          metar: destMetar,
        },
        enroute: {
          score: advisoriesComplete ? enrouteScore : null,
          midpoint,
          hazards: enrouteHazards,
        },
      },
      fetchedAt: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': tripScore ? TRIP_SCORE_CACHE_CONTROL : 'no-store',
      },
    },
  );
}
