/**
 * 16-Bit Weather Platform - Flight Route Lookup Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Allows users to search for turbulence PIREPs along a flight route
 * Accepts departure/arrival airports or auto-fills from flight lookup
 */

'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Plane, MapPin, Search, AlertTriangle, Route, ArrowRight, RefreshCw, Info } from 'lucide-react';
import { LoadingSpinner } from '@/components/ui/loading-state';
import { cn } from '@/lib/utils';
import { formatTimeAgo } from '@/lib/format-time-ago';
import { themeTokens } from '@/lib/theme-tokens';
import type { FlightLookupResult } from '@/lib/services/flight-lookup-service';
import { resolveRouteAirport } from '@/lib/aviation/route-airport';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import AirportClock from './AirportClock';
import FlightProgress from './FlightProgress';

const FlightNumberInput = dynamic(() => import('./FlightNumberInput'), {
  loading: () => (
    <div className="h-[60px] flex items-center justify-center bg-card border-2 border-dashed border-border rounded">
      <div className="text-center text-muted-foreground font-mono text-xs">
        <div className="animate-pulse">Loading Flight Input...</div>
      </div>
    </div>
  ),
  ssr: false
});

export type FlightData = FlightLookupResult;
type RouteAirports = Pick<FlightData, 'departure' | 'arrival'>;

const utc = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
});

function FlightTimes({ flight }: { flight: FlightData }) {
  const activeDeparture = flight.status === 'active' && !flight.livePosition?.onGround && flight.departed;
  const departure = flight.departed ?? flight.estimatedDeparture;
  return (
    <div className="mt-3 space-y-1 font-mono text-xs">
      <strong>{flight.status === 'active' ? 'Current filing' : flight.status === 'due' ? 'Departure unconfirmed' : 'Upcoming filing'}</strong>
      {activeDeparture ? (
        <FlightProgress schedule={flight.schedule} departed={activeDeparture} estimatedArrival={flight.estimatedArrival}
          departureTimeZone={flight.departureTimeZone} arrivalTimeZone={flight.arrivalTimeZone} />
      ) : (
        <dl className="grid grid-cols-2 gap-x-2 [&>:last-child]:text-right">
          <AirportClock label={flight.departed ? 'Departed' : 'Est. departure'}
            instant={departure} timeZone={flight.departureTimeZone}
            scheduled={flight.schedule?.departure} compare={flight.status !== 'due'} />
          <AirportClock label="Est. arrival" instant={flight.estimatedArrival} timeZone={flight.arrivalTimeZone}
            scheduled={flight.schedule?.arrival} compare={flight.status !== 'due'} />
        </dl>
      )}
      <p className="text-muted-foreground">
        <a className="underline" href="https://freeflightmap.com/api" target="_blank" rel="noopener noreferrer">FreeFlightMap</a>
        {flight.schedule && <> · <a className="underline" href="https://aviationstack.com/" target="_blank" rel="noopener noreferrer">Aviationstack schedule</a></>}
        {flight.fetchedAt && <> · Checked {utc.format(new Date(flight.fetchedAt))} UTC</>} · Plans may change.
      </p>
    </div>
  );
}

interface RoutePIREP {
  id: string;
  latitude: number;
  longitude: number;
  altitudeFt: number;
  turbulenceIntensity: string | null;
  turbulenceType: string | null;
  observationTime: string;
  rawText: string;
}

interface FlightRouteLookupProps {
  initialFlight?: FlightData;
  onRouteSearch?: (departure: string, arrival: string) => void;
}

// Calculate distance between two points (Haversine formula)
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3959; // Earth radius in miles
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Check if a point is within corridor of a great circle route
function isPointNearRoute(
  pointLat: number,
  pointLon: number,
  depLat: number,
  depLon: number,
  arrLat: number,
  arrLon: number,
  corridorWidth: number = 100 // miles
): boolean {
  const routeDist = calculateDistance(depLat, depLon, arrLat, arrLon);
  const distToDep = calculateDistance(pointLat, pointLon, depLat, depLon);
  const distToArr = calculateDistance(pointLat, pointLon, arrLat, arrLon);

  // Point should be between departure and arrival (with some margin)
  if (distToDep > routeDist + corridorWidth || distToArr > routeDist + corridorWidth) {
    return false;
  }

  // Calculate perpendicular distance to route using cross-track error approximation
  // This is simplified; actual implementation would use spherical geometry
  const bearing1 = Math.atan2(
    Math.sin((pointLon - depLon) * Math.PI / 180) * Math.cos(pointLat * Math.PI / 180),
    Math.cos(depLat * Math.PI / 180) * Math.sin(pointLat * Math.PI / 180) -
    Math.sin(depLat * Math.PI / 180) * Math.cos(pointLat * Math.PI / 180) * Math.cos((pointLon - depLon) * Math.PI / 180)
  );

  const bearing2 = Math.atan2(
    Math.sin((arrLon - depLon) * Math.PI / 180) * Math.cos(arrLat * Math.PI / 180),
    Math.cos(depLat * Math.PI / 180) * Math.sin(arrLat * Math.PI / 180) -
    Math.sin(depLat * Math.PI / 180) * Math.cos(arrLat * Math.PI / 180) * Math.cos((arrLon - depLon) * Math.PI / 180)
  );

  const crossTrack = Math.asin(Math.sin(distToDep / 3959) * Math.sin(bearing1 - bearing2)) * 3959;

  return Math.abs(crossTrack) <= corridorWidth;
}

function getTurbulenceSeverityVar(intensity: string | null): string {
  if (!intensity) return '--severity-light';
  const upper = intensity.toUpperCase();
  if (upper.includes('EXTRM') || upper.includes('EXTREME')) return '--severity-extreme';
  if (upper.includes('SEV')) return '--severity-severe';
  if (upper.includes('MOD')) return '--severity-moderate';
  return '--severity-light';
}

export default function FlightRouteLookup({ initialFlight, onRouteSearch }: FlightRouteLookupProps): React.JSX.Element {
  const themeClasses = themeTokens.weather;

  const [departureCode, setDepartureCode] = useState('');
  const [arrivalCode, setArrivalCode] = useState('');
  const [routeAirports, setRouteAirports] = useState<RouteAirports | null>(initialFlight ?? null);
  const [flightData, setFlightData] = useState<FlightData | null>(initialFlight || null);

  const [isSearching, setIsSearching] = useState(false);
  const [routePireps, setRoutePireps] = useState<RoutePIREP[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [mounted, setMounted] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const [routeRevision, setRouteRevision] = useState(0);
  const routeRevisionRef = useRef(0);
  useEffect(() => () => requestRef.current?.abort(), []);

  // Fix hydration mismatch - only render time-dependent values after mount
  useEffect(() => {
    setMounted(true);
  }, []);

  const handleRouteSearch = useCallback(async (depCode: string, arrCode: string, airports?: RouteAirports | null) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setRoutePireps([]);
    setHasSearched(false);
    setIsSearching(false);
    const departure = resolveRouteAirport(depCode, airports?.departure);
    const arrival = resolveRouteAirport(arrCode, airports?.arrival);
    if (!departure || !arrival) {
      setSearchError('Airport not found in the supported US hub list. Try SFO or KSFO, or use flight lookup for other airports.');
      return;
    }
    if (departure.icao === arrival.icao) {
      setSearchError('Departure and arrival airports must be different');
      return;
    }
    const dep = departure.icao;
    const arr = arrival.icao;
    const { lat: depLat, lon: depLon } = departure;
    const { lat: arrLat, lon: arrLon } = arrival;
    setIsSearching(true);
    setSearchError(null);

    try {
      const response = await fetchWithTimeout('/api/aviation/pireps?hours=4&turbulenceOnly=false', { signal: controller.signal, timeoutMs: 15000, maxRetries: 0 });

      if (!response.ok) {
        throw new Error('Failed to fetch PIREP data');
      }

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Unknown error');
      }

      const filteredPireps: RoutePIREP[] = result.data.pireps
        .filter((pirep: RoutePIREP) => {
          return isPointNearRoute(
            pirep.latitude,
            pirep.longitude,
            depLat,
            depLon,
            arrLat,
            arrLon,
            150 // 150 mile corridor
          );
        })
        .slice(0, 20); // Limit to 20 results

      if (controller.signal.aborted) return;
      setRoutePireps(filteredPireps);
      setHasSearched(true);

      if (onRouteSearch) {
        onRouteSearch(dep, arr);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('[FlightRouteLookup]', error);
      setSearchError('Unable to fetch turbulence data. Please try again.');
    } finally {
      if (!controller.signal.aborted) setIsSearching(false);
    }
  }, [onRouteSearch]);

  useEffect(() => {
    if (initialFlight) {
      setRouteAirports({ departure: initialFlight.departure, arrival: initialFlight.arrival });
      setFlightData(initialFlight);
      setDepartureCode(initialFlight.departure.icao);
      setArrivalCode(initialFlight.arrival.icao);
      handleRouteSearch(initialFlight.departure.icao, initialFlight.arrival.icao, initialFlight);
    }
  }, [initialFlight, handleRouteSearch]);

  const handleFlightFound = useCallback((data: FlightData) => {
    if (routeRevision !== routeRevisionRef.current) return;
    setRouteAirports({ departure: data.departure, arrival: data.arrival });
    setFlightData(data);
    setDepartureCode(data.departure.icao);
    setArrivalCode(data.arrival.icao);
    handleRouteSearch(data.departure.icao, data.arrival.icao, data);
  }, [handleRouteSearch, routeRevision]);

  const invalidateFlightLookup = () => {
    routeRevisionRef.current += 1;
    setRouteRevision(routeRevisionRef.current);
  };

  const resetReports = () => {
    requestRef.current?.abort();
    setIsSearching(false);
    setHasSearched(false);
    setRoutePireps([]);
    setSearchError(null);
  };

  const clearResults = () => {
    invalidateFlightLookup();
    resetReports();
    setFlightData(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    invalidateFlightLookup();
    // resolveRouteAirport uses the stored coordinates only for matching codes.
    handleRouteSearch(departureCode, arrivalCode, routeAirports);
  };

  const handleClear = () => {
    clearResults();
    setRouteAirports(null);
    setDepartureCode('');
    setArrivalCode('');
  };

  const formatAltitude = (ft: number): string => {
    if (ft >= 18000) {
      return `FL${Math.round(ft / 100)}`;
    }
    return `${ft.toLocaleString()} ft`;
  };

  return (
    <div className={cn('space-y-4', themeClasses.background)}>
      <div className={cn('p-4 border-2 rounded', themeClasses.borderColor)}>
        <div className={cn('flex items-center gap-2 mb-3', themeClasses.headerText)}>
          <Plane className="w-4 h-4 text-primary" aria-hidden="true" />
          <span className="text-sm font-mono font-bold uppercase">Search by Flight Number</span>
        </div>
        <FlightNumberInput
          routeRevision={routeRevision}
          onFlightFound={handleFlightFound}
          onSearchStart={() => {
            resetReports();
            if (flightData) {
              setRouteAirports(null);
              setFlightData(null);
              setDepartureCode('');
              setArrivalCode('');
            }
          }}
        />
      </div>

      {flightData && (
        <div
          className={cn('p-4 border-2 rounded bg-primary/10', themeClasses.borderColor)}
          aria-label={`Flight ${flightData.flightNumber} from ${flightData.departure.city} to ${flightData.arrival.city}`}
        >
          <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Plane className="w-4 h-4 text-primary" aria-hidden="true" />
              <span className={cn('text-sm font-mono font-bold', themeClasses.accentText)}>
                {flightData.flightNumber}
              </span>
              <span className={cn('text-xs font-mono opacity-70', themeClasses.text)}>
                {flightData.airline.name}
              </span>
              {flightData.mock && (
                <span
                  className="text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase tracking-wider"
                  style={{
                    color: 'var(--severity-moderate)',
                    backgroundColor: 'var(--severity-moderate-bg)',
                    border: '1px solid var(--severity-moderate)',
                  }}
                  title="Route data is synthesized for demonstration."
                  aria-label="Demo data: route is synthesized, not from a live provider"
                >
                  Demo data
                </span>
              )}
            </div>
            <button
              onClick={handleClear}
              className={cn(
                'p-1 text-xs font-mono border rounded hover:bg-muted transition-colors',
                themeClasses.borderColor,
                themeClasses.text
              )}
              aria-label="Clear flight selection"
            >
              Clear
            </button>
          </div>
          <div className="flex items-center gap-3 font-mono text-sm flex-wrap">
            <div className="flex items-center gap-1">
              <MapPin
                className="w-3 h-3"
                style={{ color: 'var(--severity-light)' }}
                aria-hidden="true"
              />
              <span className={themeClasses.text}>{flightData.departure.iata || flightData.departure.icao}</span>
              <span className={cn('text-xs opacity-60', themeClasses.text)}>{flightData.departure.city}</span>
            </div>
            <ArrowRight className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <div className="flex items-center gap-1">
              <MapPin
                className="w-3 h-3"
                style={{ color: 'var(--severity-extreme)' }}
                aria-hidden="true"
              />
              <span className={themeClasses.text}>{flightData.arrival.iata || flightData.arrival.icao}</span>
              <span className={cn('text-xs opacity-60', themeClasses.text)}>{flightData.arrival.city}</span>
            </div>
          </div>
          {flightData.source === 'freeflightmap' && <FlightTimes flight={flightData} />}
        </div>
      )}

      <div className={cn('p-4 border-2 rounded', themeClasses.borderColor)}>
        <div className={cn('flex items-center gap-2 mb-3', themeClasses.headerText)}>
          <Route className="w-4 h-4 text-primary" aria-hidden="true" />
          <span className="text-sm font-mono font-bold uppercase">Manual Route Entry</span>
        </div>
        <p className="text-xs font-mono text-muted-foreground mb-3">Manual entry supports major US hubs. Flight lookup can supply other airports.</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="departure-code" className={cn('block text-xs font-mono mb-1 uppercase', themeClasses.text)}>
                Departure (IATA or ICAO)
              </label>
              <input
                id="departure-code"
                type="text"
                value={departureCode}
                onChange={(e) => { clearResults(); setDepartureCode(e.target.value.toUpperCase()); }}
                placeholder="SFO or KSFO"
                maxLength={4}
                className={cn(
                  'w-full px-3 py-2 font-mono text-sm border-2 rounded bg-card uppercase',
                  themeClasses.borderColor,
                  themeClasses.text,
                  'focus:outline-none focus:ring-2 focus:ring-primary'
                )}
                data-testid="departure-input"
              />
            </div>

            <div className="hidden sm:flex items-end pb-2">
              <ArrowRight className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
            </div>

            <div className="flex-1">
              <label htmlFor="arrival-code" className={cn('block text-xs font-mono mb-1 uppercase', themeClasses.text)}>
                Arrival (IATA or ICAO)
              </label>
              <input
                id="arrival-code"
                type="text"
                value={arrivalCode}
                onChange={(e) => { clearResults(); setArrivalCode(e.target.value.toUpperCase()); }}
                placeholder="DEN or KDEN"
                maxLength={4}
                className={cn(
                  'w-full px-3 py-2 font-mono text-sm border-2 rounded bg-card uppercase',
                  themeClasses.borderColor,
                  themeClasses.text,
                  'focus:outline-none focus:ring-2 focus:ring-primary'
                )}
                data-testid="arrival-input"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSearching || !departureCode || !arrivalCode}
            className={cn(
              'w-full flex items-center justify-center gap-2 px-4 py-2 font-mono text-sm font-bold border-2 rounded transition-colors',
              themeClasses.borderColor,
              isSearching || !departureCode || !arrivalCode
                ? 'opacity-50 cursor-not-allowed bg-muted'
                : 'bg-primary/20 hover:bg-primary/30 text-primary'
            )}
            data-testid="search-route-button"
          >
            {isSearching ? (
              <>
                <LoadingSpinner size="sm" label="Searching route" />
                Searching Route...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" aria-hidden="true" />
                Search Turbulence Along Route
              </>
            )}
          </button>
        </form>
      </div>

      {searchError && (
        <div
          className={cn('p-3 border-2 rounded', themeClasses.borderColor)}
          style={{
            backgroundColor: 'var(--severity-extreme-bg)',
            borderColor: 'var(--severity-extreme)',
          }}
          role="alert"
          aria-live="polite"
        >
          <div
            className="flex items-center gap-2 font-mono text-sm"
            style={{ color: 'var(--severity-extreme)' }}
          >
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            {searchError}
          </div>
        </div>
      )}

      {hasSearched && !searchError && (
        <div className={cn('p-4 border-2 rounded', themeClasses.borderColor)}>
          <div className="flex items-center justify-between mb-3">
            <div className={cn('flex items-center gap-2', themeClasses.headerText)}>
              <AlertTriangle
                className="w-4 h-4"
                style={{ color: 'var(--severity-moderate)' }}
                aria-hidden="true"
              />
              <span className="text-sm font-mono font-bold uppercase">
                Turbulence Reports Along Route
              </span>
            </div>
            <button
              onClick={() => handleRouteSearch(departureCode, arrivalCode, routeAirports)}
              disabled={isSearching}
              className={cn(
                'p-1.5 border-2 rounded hover:bg-muted transition-colors',
                themeClasses.borderColor,
                isSearching && 'opacity-50 cursor-not-allowed'
              )}
              aria-label="Refresh route data"
            >
              <RefreshCw className={cn('w-4 h-4', isSearching && 'animate-spin')} aria-hidden="true" />
            </button>
          </div>

          {routePireps.length === 0 ? (
            <div
              className={cn('flex items-center gap-2 p-3 rounded', themeClasses.text)}
              style={{ backgroundColor: 'var(--severity-light-bg)' }}
              role="status"
            >
              <Info
                className="w-4 h-4"
                style={{ color: 'var(--severity-light)' }}
                aria-hidden="true"
              />
              <span className="font-mono text-sm">
                No significant turbulence reported along this route in the last 4 hours.
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className={cn('text-xs font-mono mb-2', themeClasses.text)}>
                <span className={themeClasses.accentText}>{routePireps.length}</span> PIREPs found within 150nm of route
              </div>
              <div
                className="max-h-[300px] overflow-y-auto space-y-2"
                role="list"
                aria-label="Turbulence reports along route"
              >
                {routePireps.map((pirep) => (
                  <div
                    key={pirep.id}
                    className={cn(
                      'p-3 border-2 rounded font-mono text-xs bg-card/50',
                      themeClasses.borderColor
                    )}
                    role="listitem"
                  >
                    <div className="flex items-center justify-between mb-1 flex-wrap gap-1">
                      <div className="flex items-center gap-2">
                        <span style={{ color: `var(${getTurbulenceSeverityVar(pirep.turbulenceIntensity)})` }}>
                          {pirep.turbulenceIntensity || 'SMOOTH'}
                        </span>
                        {pirep.turbulenceType && (
                          <span className="opacity-60">({pirep.turbulenceType})</span>
                        )}
                      </div>
                      <span className="opacity-60">{mounted ? formatTimeAgo(pirep.observationTime) : '...'}</span>
                    </div>
                    <div className="flex items-center gap-4 opacity-70 flex-wrap">
                      <span>{formatAltitude(pirep.altitudeFt)}</span>
                      <span>
                        {Math.abs(pirep.latitude).toFixed(2)}{pirep.latitude >= 0 ? 'N' : 'S'}, {Math.abs(pirep.longitude).toFixed(2)}{pirep.longitude >= 0 ? 'E' : 'W'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className={cn('text-xs font-mono opacity-60 text-center', themeClasses.text)}>
        PIREP data from NOAA Aviation Weather Center - Updated every 5 minutes
      </div>
    </div>
  );
}
