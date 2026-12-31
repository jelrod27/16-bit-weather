'use client';

import { useEffect, useMemo, useState } from 'react';
import { Navigation2, Plane, X } from 'lucide-react';
import { useFlightTiming } from '@/hooks/useFlightTiming';
import { operatorName } from '@/lib/aviation/airlines';
import { cn } from '@/lib/utils';
import { findAirportByCode } from '@/lib/data/major-us-airports';
import AircraftPhoto from './AircraftPhoto';
import FlightProgress from './FlightProgress';
import ScheduleSource from './ScheduleSource';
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
  // The parent keys this panel by aircraft and callsign, not by position.
  const [selection] = useState(aircraft);
  const [standing, setStanding] = useState<RouteInfo | null>(null);
  const { timing, leg, routeStatus, retryRoute, schedule, scheduleMissing, retrySchedule } =
    useFlightTiming(aircraft.onGround ? null : selection.callsign);
  const hasTiming = !!timing;
  // A late standing-route response must not refit a complete flight plan.
  const resolved = hasTiming && leg?.filed && leg.originAirport && leg.destinationAirport ? null : standing;
  const route = useMemo<RouteInfo | null>(() => {
    // A standing route can describe a previous leg of a reused callsign.
    if (!leg) return resolved;
    const filed = hasTiming ? leg.filed ?? undefined : undefined;
    if (!filed && leg.origin === resolved?.originAirport?.icao
      && leg.destination === resolved.destinationAirport?.icao) return resolved;
    if (!hasTiming) return { origin: null, destination: null };
    return {
      filed,
      origin: leg.origin,
      destination: leg.destination,
      originAirport: leg.originAirport ?? filedAirport(leg.origin, filed?.originAirport ?? null, resolved?.originAirport),
      destinationAirport: leg.destinationAirport ?? filedAirport(leg.destination, filed?.destinationAirport ?? null, resolved?.destinationAirport),
    };
  }, [resolved, leg, hasTiming]);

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
          setStanding(next);
        })
        .catch(() => {
          if (!cancelled) setStanding({ origin: null, destination: null });
        });
    }

    return () => {
      cancelled = true;
    };
  }, [selection]);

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
        {timing && (
          <>
            <FlightProgress schedule={schedule} departed={timing.departed} estimatedArrival={timing.estimatedArrival}
              departureTimeZone={timing.departureTimeZone} arrivalTimeZone={timing.arrivalTimeZone} />
            <p className="mt-2 text-xs text-muted-foreground">
              {!route?.filed && (
                <><a className="underline" href="https://freeflightmap.com/api" target="_blank" rel="noopener noreferrer">FreeFlightMap</a> · </>
              )}
              {schedule && (
                <><ScheduleSource provider={schedule.provider} /> · </>
              )}
              Checked {timing.fetchedAt.slice(11, 16)} UTC
            </p>
            {timing.canCheckSchedule && !schedule && (
              <div aria-live="polite" className="mt-1 text-xs">
                {scheduleMissing ? (
                  <>
                    <p className="text-muted-foreground">Airline schedule unavailable. Try again shortly.</p>
                    <button type="button" className="min-h-11 font-semibold text-primary underline underline-offset-4"
                      onClick={retrySchedule}>
                      Retry schedule
                    </button>
                  </>
                ) : (
                  <p className="text-muted-foreground">Checking schedule…</p>
                )}
              </div>
            )}
          </>
        )}
        {!aircraft.onGround && route && timing === null && (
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
        {timing?.filed ? (
          <div className="space-y-1 text-xs" role="status">
            <p className="font-semibold">
              Filed route · <a className="underline" href="https://freeflightmap.com/api" target="_blank" rel="noopener noreferrer">FreeFlightMap</a>
            </p>
            <p className="font-mono [overflow-wrap:anywhere]">{timing.filed.text}</p>
            {timing.filed.unresolved.length > 0 && (
              <p className="[overflow-wrap:anywhere]">Map gaps at {timing.filed.unresolved.join(', ')}</p>
            )}
            <p className="text-muted-foreground">FAA NASR · {timing.filed.cycle}</p>
            <p className="text-muted-foreground">
              Retrieved {timing.filed.fetchedAt.slice(11, 16)} UTC by callsign. Plans can lag by five minutes.
              The weather brief uses the direct airport corridor.
            </p>
          </div>
        ) : routeStatus && (
          <div className="space-y-1 text-xs">
            <p role="status" className="text-muted-foreground">
              {routeStatus === 'loading' ? 'Checking filed route…'
                : routeStatus === 'limited' ? 'Lookup limit reached. Try again in a minute.'
                : routeStatus === 'unavailable' ? 'Filed route unavailable. Try again later.'
                : timing ? 'No route published for this flight.' : 'No current public filing for this callsign.'}
            </p>
            {routeStatus !== 'loading' && (
              <button type="button" onClick={retryRoute}
                className="min-h-11 font-semibold text-primary underline underline-offset-4">
                Retry filed route
              </button>
            )}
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
