'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { findAirportByCode } from '@/lib/data/major-us-airports';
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

type PhotoInfo = {
  thumbnail?: string;
  link?: string;
};

export type AircraftSelectionPanelProps = {
  aircraft: Aircraft;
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
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [photo, setPhoto] = useState<PhotoInfo | null>(null);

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
          setRoute(next);
          onRouteResolved?.(next);
        })
        .catch(() => {
          if (!cancelled) setRoute({ origin: null, destination: null });
        });
    }

    void fetch(`/api/aviation/aircraft/photo?hex=${encodeURIComponent(selection.icao24)}`)
      .then((r) => r.json())
      .then((data: { photos?: Array<{ thumbnail?: { src?: string }; link?: string }> }) => {
        if (cancelled) return;
        const first = data.photos?.[0];
        setPhoto({
          thumbnail: first?.thumbnail?.src,
          link: first?.link,
        });
      })
      .catch(() => {
        if (!cancelled) setPhoto(null);
      });

    return () => {
      cancelled = true;
      request.current?.abort();
    };
  }, [selection, onRouteResolved]);

  async function loadFiledRoute(): Promise<void> {
    if (!selection.callsign || lookup === 'loading') return;
    const controller = new AbortController();
    request.current = controller;
    setLookup('loading');
    const params = new URLSearchParams({ callsign: selection.callsign });
    if (selection.registration) params.set('registration', selection.registration);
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
      setRoute(next);
      onRouteResolved?.(next);
      setLookup('idle');
    } catch {
      if (!controller.signal.aborted) setLookup('error');
    }
  }

  const stats = useMemo(
    () => [
      { label: 'Alt', value: aircraft.altitudeFt != null ? `${aircraft.altitudeFt.toLocaleString()} ft` : '—' },
      { label: 'GS', value: aircraft.groundSpeedKt != null ? `${Math.round(aircraft.groundSpeedKt)} kt` : '—' },
      { label: 'Track', value: aircraft.trackDeg != null ? `${Math.round(aircraft.trackDeg)}°` : '—' },
      { label: 'VS', value: aircraft.verticalRateFpm != null ? `${Math.round(aircraft.verticalRateFpm)} fpm` : '—' },
      { label: 'Squawk', value: aircraft.squawk ?? '—' },
      { label: 'Type', value: aircraft.typeCode ?? '—' },
    ],
    [aircraft],
  );

  const originLabel = route?.originAirport
    ? `${route.originAirport.iata ?? route.originAirport.icao}${route.originAirport.name ? ` · ${route.originAirport.name}` : ''}`
    : route?.origin ?? null;
  const destLabel = route?.destinationAirport
    ? `${route.destinationAirport.iata ?? route.destinationAirport.icao}${route.destinationAirport.name ? ` · ${route.destinationAirport.name}` : ''}`
    : route?.destination ?? null;

  return (
    <aside
      className={cn(
        'flex min-w-0 flex-col border border-border bg-card/95 font-mono text-sm shadow-lg backdrop-blur',
        className,
      )}
      data-testid="aircraft-selection-panel"
      aria-label="Selected aircraft"
    >
      <div className="flex items-start justify-between gap-2 border-b border-border p-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Selected</p>
          <h3 className="text-lg font-bold text-foreground">
            {aircraft.callsign ?? aircraft.icao24.toUpperCase()}
          </h3>
          <p className="text-xs text-muted-foreground">
            {aircraft.registration ?? '—'} · {aircraft.icao24.toUpperCase()} · {aircraft.source}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-border p-1 text-muted-foreground hover:text-foreground"
          aria-label="Close selection"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 p-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded border border-border/60 bg-background/40 px-2 py-1">
            <div className="text-[10px] uppercase text-muted-foreground">{s.label}</div>
            <div className="font-semibold">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-border px-3 py-2">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Route</p>
        {originLabel || destLabel ? (
          <>
            <div>
              <div className="text-[10px] uppercase text-green-400">Origin</div>
              <div className="text-xs font-semibold leading-snug">{originLabel ?? '—'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-red-400">Destination</div>
              <div className="text-xs font-semibold leading-snug">{destLabel ?? '—'}</div>
            </div>
            {route?.airportCodes && (
              <p className="text-[10px] text-muted-foreground">{route.airportCodes}</p>
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {!route && selection.callsign ? 'Looking up airports…' : 'Route unknown for this callsign'}
          </p>
        )}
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
              className="min-h-11 w-full rounded border border-primary px-2 font-semibold text-primary hover:bg-primary/10 disabled:opacity-60">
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
        <p className="text-[10px] text-muted-foreground">Live trail points: {trail.length}</p>
      </div>

      {photo?.thumbnail && (
        <div className="border-t border-border p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.thumbnail}
            alt={aircraft.callsign ? `${aircraft.callsign} aircraft` : 'Aircraft'}
            className="h-28 w-full rounded object-cover"
          />
          {photo.link && (
            <a
              href={photo.link}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block text-[10px] text-primary underline"
            >
              Photo via Planespotters
            </a>
          )}
        </div>
      )}
    </aside>
  );
}
