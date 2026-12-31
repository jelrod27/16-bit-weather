'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigation2, Plane, X } from 'lucide-react';
import { useFlightTiming } from '@/hooks/useFlightTiming';
import { operatorName } from '@/lib/aviation/airlines';
import { cn } from '@/lib/utils';
import { findAirportByCode } from '@/lib/data/major-us-airports';
import AircraftPhoto from './AircraftPhoto';
import FlightProgress from './FlightProgress';
import type { Aircraft } from '@/lib/aviation/aircraft-types';
import type { FiledRoute } from '@/lib/services/filed-route';

export type RouteInfo = {
  filed?: FiledRoute;
  origin: string | null;
  destination: string | null;
  originAirport?: {
    icao: string;
    iata: string | null;
    name: string | null;
    lat: number | null;
    lon: number | null;
  } | null;
  destinationAirport?: {
    icao: string;
    iata: string | null;
    name: string | null;
    lat: number | null;
    lon: number | null;
  } | null;
  airportCodes?: string | null;
  source?: string;
};

export type AircraftSelectionPanelProps = {
  aircraft: Aircraft;
  areaFlights: Aircraft[];
  trail: Array<{ lat: number; lon: number; at: number }>;
  onClose: () => void;
  onRouteResolved?: (route: RouteInfo) => void;
  className?: string;
};

function filedAirport(
  code: string,
  position: FiledRoute['originAirport'],
  previous: RouteInfo['originAirport'],
): RouteInfo['originAirport'] {
  const airport = previous?.icao === code ? previous : findAirportByCode(code);
  return position ? { name: null, iata: null, ...airport, ...position } : airport ?? null;
}

export default function AircraftSelectionPanel({
  aircraft,
  areaFlights,
  trail,
  onClose,
  onRouteResolved,
  className,
}: AircraftSelectionPanelProps) {
  // The parent keys this panel by aircraft and callsign. Polling positions
  // must not restart route/photo lookups or replace a requested flight plan.
  const [selection] = useState(aircraft);
  const request = useRef<AbortController | null>(null);
  const [lookup, setLookup] = useState<'idle' | 'loading' | 'missing' | 'limited' | 'disabled' | 'error'>('idle');
  const [resolved, setResolved] = useState<RouteInfo | null>(null);
  const { timing, leg, schedule, checkSchedule, scheduleStatus } = useFlightTiming(aircraft.onGround ? null : selection.callsign);
  const hasTiming = !!timing;
  const route = useMemo<RouteInfo | null>(() => {
    // The standing route may describe a different leg of a reused callsign.
    // Prefer the current filing, but never replace a manually loaded route.
    if (!leg || resolved?.filed) return resolved;
    if (leg.origin === resolved?.originAirport?.icao
      && leg.destination === resolved.destinationAirport?.icao) return resolved;
    if (!hasTiming) return { origin: null, destination: null };
    return {
      origin: leg.origin,
      destination: leg.destination,
      originAirport: leg.originAirport ?? filedAirport(leg.origin, null, resolved?.originAirport),
      destinationAirport: leg.destinationAirport ?? filedAirport(leg.destination, null, resolved?.destinationAirport),
    };
  }, [resolved, leg, hasTiming]);
  const showTiming = timing && (!route?.filed ||
    (route.origin === timing.origin && route.destination === timing.destination));

  useEffect(() => {
    onRouteResolved?.(route ?? { origin: null, destination: null });
  }, [route, onRouteResolved]);

  useEffect(() => {
    let cancelled = false;
    const callsign = selection.callsign;
    if (callsign) {
      const params = new URLSearchParams({
        callsign,
        lat: String(selection.lat),
        lon: String(selection.lon),
      });
      void fetch(`/api/aviation/aircraft/route?${params}`)
        .then((r) => r.json())
        .then((data: RouteInfo & { error?: string }) => {
          if (cancelled) return;
          const next: RouteInfo = {
            origin: data.origin ?? null,
            destination: data.destination ?? null,
            originAirport: data.originAirport ?? null,
            destinationAirport: data.destinationAirport ?? null,
            airportCodes: data.airportCodes ?? null,
            source: data.source,
          };
          setResolved(previous => previous?.filed ? previous : next);
        })
        .catch(() => {
          if (!cancelled) setResolved(previous => previous ?? { origin: null, destination: null });
        });
    }

    return () => {
      cancelled = true;
      request.current?.abort();
    };
  }, [selection]);

  async function loadFiledRoute(): Promise<void> {
    if (!selection.callsign || lookup === 'loading') return;
    const controller = new AbortController();
    request.current = controller;
    setLookup('loading');
    const params = new URLSearchParams({ callsign: selection.callsign });
    try {
      const response = await fetch(`/api/aviation/aircraft/filed-route?${params}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setLookup(response.status === 404 ? 'missing' : response.status === 429 ? 'limited'
          : response.status === 503 ? 'disabled' : 'error');
        return;
      }
      const filed: FiledRoute = await response.json();
      if (controller.signal.aborted) return;
      const next: RouteInfo = {
        origin: filed.origin, destination: filed.destination, filed,
        originAirport: filedAirport(filed.origin, filed.originAirport, route?.originAirport),
        destinationAirport: filedAirport(filed.destination, filed.destinationAirport, route?.destinationAirport),
      };
      setResolved(next);
      setLookup('idle');
    } catch {
      if (!controller.signal.aborted) setLookup('error');
    }
  }

  const operator = operatorName(aircraft.callsign);
  const ident = aircraft.callsign || aircraft.icao24.toUpperCase();
  const stats = [
    ['Altitude', aircraft.altitudeFt?.toLocaleString(), 'ft'],
    ['Ground speed', aircraft.groundSpeedKt == null ? null : Math.round(aircraft.groundSpeedKt), 'kt'],
    ['Vertical rate', aircraft.verticalRateFpm == null ? null : Math.round(aircraft.verticalRateFpm), 'fpm'],
    ['Track', aircraft.trackDeg == null ? null : Math.round(aircraft.trackDeg) % 360, '°'],
    ['Squawk', aircraft.squawk],
    ['Type', aircraft.typeCode],
  ] as const;
  const origin = route?.originAirport?.iata || route?.originAirport?.icao || route?.origin;
  const destination = route?.destinationAirport?.iata || route?.destinationAirport?.icao || route?.destination;

  return (
    <aside
      id="flight-details"
      className={cn(
        'flex min-w-0 scroll-mt-20 flex-col overflow-hidden rounded-lg border border-border bg-card text-sm shadow-md',
        className,
      )}
      data-testid="aircraft-selection-panel"
      aria-label="Selected aircraft"
    >
      <div className="flex items-start justify-between gap-2 bg-[#0c203e] py-3 pl-4 pr-2 text-white">
        <div>
          <h3 className="text-xl font-bold leading-tight">{operator ?? ident}</h3>
          <p className="mt-1 font-mono text-sm text-sky-200">
            {operator && <strong className="mr-2 text-[#ffda75]">{ident}</strong>}
            {aircraft.registration || (operator ? aircraft.icao24.toUpperCase() : 'Registration unknown')}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close selection"
          className="grid size-11 shrink-0 place-items-center rounded-md text-sky-100 hover:bg-white/15">
          <X className="size-5" />
        </button>
      </div>

      <div className="px-4 py-3">
        {origin || destination ? (
          <div className="grid grid-cols-2 gap-x-4">
            <div className="col-span-2 flex items-center justify-between gap-3">
              <strong className="text-3xl"><span className="sr-only">Origin </span>{origin ?? '—'}</strong>
              <div aria-hidden className="flex flex-1 items-center text-primary">
                <span className="size-2 rounded-full border-2 border-current" />
                <span className="flex-1 border-t border-dashed" />
                <Plane className="mx-2 size-5 rotate-45 fill-current" />
                <span className="flex-1 border-t border-dashed" />
                <span className="size-2 rounded-full bg-current" />
              </div>
              <strong className="text-3xl"><span className="sr-only">Destination </span>{destination ?? '—'}</strong>
            </div>
            <span className="text-xs text-muted-foreground">{route?.originAirport?.name}</span>
            <span className="text-right text-xs text-muted-foreground">{route?.destinationAirport?.name}</span>
            {route?.airportCodes && <span className="col-span-2 mt-1 text-center text-xs text-muted-foreground">{route.airportCodes}</span>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {!route && selection.callsign ? 'Looking up airports…' : 'Route unknown for this callsign'}
          </p>
        )}
        {showTiming && (
          <>
            <FlightProgress schedule={schedule} departed={timing.departed} estimatedArrival={timing.estimatedArrival}
              departureTimeZone={timing.departureTimeZone} arrivalTimeZone={timing.arrivalTimeZone} />
            <p className="mt-2 text-xs text-muted-foreground">
              {!route?.filed && (
                <><a className="underline" href="https://freeflightmap.com/api" target="_blank" rel="noopener noreferrer">FreeFlightMap</a> · </>
              )}
              {schedule && (
                <><a className="underline" href="https://aviationstack.com/" target="_blank" rel="noopener noreferrer">Aviationstack schedule</a> · </>
              )}
              Checked {timing.fetchedAt.slice(11, 16)} UTC
            </p>
            {timing.canCheckSchedule && !schedule && (
              <div aria-live="polite" className="mt-1 text-xs">
                {scheduleStatus === 'missing' && (
                  <p className="text-muted-foreground">Airline schedule unavailable. Try again shortly.</p>
                )}
                <button type="button" className="min-h-11 font-semibold text-primary underline underline-offset-4"
                  disabled={scheduleStatus === 'loading'} onClick={checkSchedule}>
                  {scheduleStatus === 'loading' ? 'Checking schedule…'
                    : scheduleStatus === 'missing' ? 'Retry schedule' : 'Check airline schedule'}
                </button>
              </div>
            )}
          </>
        )}
        {!aircraft.onGround && route && !showTiming && timing !== undefined && (
          <p className="mt-2 text-xs text-muted-foreground">No current flight times available.</p>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-x-1 gap-y-3 border-y border-border bg-muted/40 px-4 py-3 tabular-nums">
        {stats.map(([label, value, unit]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="flex items-center gap-1 text-base font-bold">
              {label === 'Track' && aircraft.trackDeg != null && (
                <Navigation2 aria-hidden className="size-4 fill-current text-primary" style={{ transform: `rotate(${aircraft.trackDeg}deg)` }} />
              )}
              <span>{value ?? '—'}{value != null && unit && (
                <span className="text-xs font-normal">{unit === '°' ? unit : ' ' + unit}</span>
              )}</span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="space-y-2 px-4 py-3">
        {route?.filed ? (
          <div className="space-y-1 text-xs" role="status">
            <p className="font-semibold">
              Filed route · <a className="underline" href="https://freeflightmap.com/api" target="_blank" rel="noopener noreferrer">FreeFlightMap</a>
            </p>
            <p className="font-mono [overflow-wrap:anywhere]">{route.filed.text}</p>
            {route.filed.unresolved.length > 0 && (
              <p className="[overflow-wrap:anywhere]">Map gaps at {route.filed.unresolved.join(', ')}</p>
            )}
            <p className="text-muted-foreground">FAA NASR · {route.filed.cycle}</p>
            <p className="text-muted-foreground">
              Retrieved {route.filed.fetchedAt.slice(11, 16)} UTC by callsign. Plans can lag by five minutes.
              The weather brief uses the direct airport corridor.
            </p>
          </div>
        ) : route && selection.callsign && (
          <div className="space-y-1 text-xs">
            <button type="button" disabled={lookup === 'loading'} onClick={loadFiledRoute}
              className="min-h-11 w-full rounded-md bg-primary px-2 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60">
              {lookup === 'loading' ? 'Checking FreeFlightMap…' : 'Load filed route'}
            </button>
            <p role="status" className="text-muted-foreground">
              {lookup === 'error' ? 'Filed route unavailable. Try again later.'
                : lookup === 'limited' ? 'Lookup limit reached. Try again in a minute.'
                : lookup === 'disabled' ? 'Filed route unavailable. FreeFlightMap is not configured.'
                : lookup === 'missing' ? 'No current public filing for this callsign.' : ''}
            </p>
          </div>
        )}
        <p className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
          <span>{aircraft.source} · {aircraft.icao24.toUpperCase()}</span>
          <span>Live trail points: {trail.length}</span>
        </p>
        {operator && <p className="text-xs text-muted-foreground">Operator inferred from callsign.</p>}
      </div>

      <AircraftPhoto aircraft={aircraft} areaFlights={areaFlights} />
    </aside>
  );
}
