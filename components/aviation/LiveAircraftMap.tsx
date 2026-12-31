'use client';

/**
 * MapLibre live ADS-B sky map.
 * Camera is user-controlled: polls update markers in place
 * and never auto-recenter except once on explicit search/select or new route OD.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LngLatBounds,
  type Map as MapLibreMap,
  type GeoJSONSource,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { AircraftFeedStatus } from '@/lib/aviation/aircraft-feed-status';
import { useTheme } from '@/components/theme-provider';
import { cn } from '@/lib/utils';
import type { Aircraft } from '@/lib/aviation/aircraft-types';
import {
  airportPointsCollection,
  routePlot,
  trailLineCollection,
  type RouteMapEndpoints,
} from '@/lib/aviation/live-map-geojson';
import { useLiveAircraftMapInit } from '@/hooks/useLiveAircraftMapInit';
import { useLiveAircraftPoll } from '@/hooks/useLiveAircraftPoll';

import type { FiledRoute } from '@/lib/services/filed-route';
import type { AdvisoryCoverage, WeatherAreas } from '@/lib/aviation/weather-areas';
import WeatherLayers from './WeatherLayers';

export type { RouteMapEndpoints };

export interface LiveAircraftMapProps {
  className?: string;
  selectedIcao24?: string | null;
  onSelectAircraft?: (aircraft: Aircraft | null) => void;
  flyTo?: { lat: number; lon: number; zoom?: number; token?: string } | null;
  onAreaFlights?: (aircraft: Aircraft[]) => void;
  onStatusChange?: (status: AircraftFeedStatus) => void;
  onWeatherOnly?: () => void;
  /** Soft-update selected aircraft from poll without resetting trail. */
  onSelectedAircraftUpdate?: (aircraft: Aircraft) => void;
  /** External aircraft override (e.g. callsign search result highlight). */
  highlightAircraft?: Aircraft | null;
  weather?: WeatherAreas | null;
  coverage?: AdvisoryCoverage;
  weatherLoading?: boolean;
  weatherFetchedAt?: number | null;
  filed?: FiledRoute;
  routeEndpoints?: RouteMapEndpoints | null;
  /** Client-collected trail since selection. */
  trail?: Array<{ lat: number; lon: number }>;
};

export default function LiveAircraftMap({
  className,
  selectedIcao24,
  onSelectAircraft,
  flyTo,
  onStatusChange,
  onAreaFlights,
  onWeatherOnly,
  onSelectedAircraftUpdate,
  highlightAircraft,
  weather = null,
  coverage = null,
  weatherLoading = false,
  weatherFetchedAt = null,
  filed,
  routeEndpoints,
  trail,
}: LiveAircraftMapProps): React.JSX.Element {
  const { theme } = useTheme();
  const darkMap = theme !== 'clear-sky' && theme !== 'daybreak';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const aircraftByIdRef = useRef<Map<string, Aircraft>>(new Map());
  const selectedRef = useRef<string | null>(null);
  const highlightRef = useRef<Aircraft | null>(null);
  const visibleRef = useRef(true);
  const fetchingRef = useRef(false);
  const lastFlyTokenRef = useRef<string | null>(null);
  const [inspected, setInspected] = useState<string[]>([]);
  const plot = useMemo(() => routePlot(routeEndpoints, filed?.fixes), [routeEndpoints, filed]);
  const onSelectRef = useRef(onSelectAircraft);
  const onStatusRef = useRef(onStatusChange);
  const onSelectedUpdateRef = useRef(onSelectedAircraftUpdate);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    selectedRef.current = selectedIcao24 ?? null;
    highlightRef.current = highlightAircraft ?? null;
    onSelectRef.current = onSelectAircraft;
    onStatusRef.current = onStatusChange;
    onSelectedUpdateRef.current = onSelectedAircraftUpdate;
  }, [
    selectedIcao24,
    highlightAircraft,
    onSelectAircraft,
    onStatusChange,
    onSelectedAircraftUpdate,
  ]);

  useLiveAircraftMapInit({
    containerRef,
    mapRef,
    aircraftByIdRef,
    onSelectRef,
    onInspect: setInspected,
    setMapReady,
  });

  const { status, retry } = useLiveAircraftPoll({
    mapRef,
    mapReady,
    aircraftByIdRef,
    selectedRef,
    highlightRef,
    visibleRef,
    fetchingRef,
    onAreaFlights,
    onStatusRef,
    onSelectedUpdateRef,
    selectedIcao24,
    highlightIcao24: highlightAircraft?.icao24,
  });

  // Only adjust the base tiles. Keep hazard, route and traffic colors intact.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    map.setPaintProperty('basemap', 'raster-brightness-min', darkMap ? 1 : 0);
    map.setPaintProperty('basemap', 'raster-brightness-max', darkMap ? 0.065 : 1);
    map.setPaintProperty('basemap', 'raster-saturation', darkMap ? -0.5 : -0.15);
    map.setPaintProperty('basemap', 'raster-hue-rotate', darkMap ? 180 : 0);
    map.setPaintProperty('basemap', 'raster-opacity', darkMap ? 0.82 : 1);
  }, [darkMap, mapReady]);

  // One-shot camera move on explicit search/select token — never on poll updates.
  useEffect(() => {
    if (!mapReady || !flyTo || !mapRef.current || routeEndpoints) return;
    const token = flyTo.token ?? `${flyTo.lat},${flyTo.lon},${flyTo.zoom ?? 8}`;
    if (lastFlyTokenRef.current === token) return;
    lastFlyTokenRef.current = token;
    mapRef.current.easeTo({
      center: [flyTo.lon, flyTo.lat],
      zoom: flyTo.zoom ?? 8,
      duration: 700,
      essential: false,
    });
  }, [mapReady, flyTo, routeEndpoints]);

  // A new route or filing fits once. Position updates leave the camera alone.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const routeSource = map.getSource('route-line') as GeoJSONSource | undefined;
    const airportSource = map.getSource('route-airports') as GeoJSONSource | undefined;
    routeSource?.setData(plot.data);
    airportSource?.setData(airportPointsCollection(routeEndpoints));

    if (plot.coordinates.length < 2) return;
    const bounds = new LngLatBounds();
    for (const point of plot.coordinates) bounds.extend(point);
    map.fitBounds(bounds, { padding: 56, maxZoom: 7, duration: 700 });
  }, [routeEndpoints, plot, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const trailSource = map.getSource('trail-line') as GeoJSONSource | undefined;
    trailSource?.setData(trailLineCollection(trail));
  }, [trail, mapReady]);

  return (
    <div
      className={cn('relative w-full overflow-hidden rounded-lg border border-border', className)}
      role="region"
      aria-label="Live aircraft map"
    >
      <WeatherLayers
        map={mapReady ? mapRef.current : null}
        weather={weather}
        coverage={coverage}
        fetchedAt={weatherFetchedAt}
        loading={weatherLoading}
        inspected={inspected}
        onInspect={setInspected}
      />
      <div
        ref={containerRef}
        className={cn('h-[clamp(320px,48svh,450px)] w-full lg:h-[min(67vh,640px)]', darkMap ? 'bg-[#0e5096]' : 'bg-[#e8e4dc]')}
        data-testid="live-aircraft-map"
      />
      {(plot.hasLine || plot.fixCount > 0) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border bg-card px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-2">
            {filed ? (
              <>
                {plot.hasLine && <span className="w-7 border-t-[3px] border-[#0456ad]" />}
                {filed.unresolved.length ? 'Partial filed route' : 'Filed route'} · {plot.fixCount
                  ? `${plot.fixCount} ${plot.fixCount === 1 ? 'fix' : 'fixes'}` : 'Direct'}
              </>
            ) : (
              <><span className="w-7 border-t-[3px] border-dashed border-[#0284c7]" />Estimated direct route</>
            )}
          </span>
          {trail && trail.length > 1 && <span className="inline-flex items-center gap-2">
            <span className="w-7 border-t-[3px] border-[#ca8a04]" />Observed trail
          </span>}
        </div>
      )}
      {status.state === 'unavailable' && (
        <div
          className="absolute bottom-16 left-3 right-3 rounded border border-orange-500/50 bg-black/70 px-3 py-2 font-mono text-xs text-orange-300"
          role="status"
        >
          <p>Aircraft traffic unavailable. Previous traffic markers have been hidden.</p>
          {status.updatedAt && <p>Last successful update: {new Date(status.updatedAt).toUTCString()}</p>}
          <button type="button" className="underline mr-4 mt-2" onClick={() => void retry()}>Retry aircraft traffic</button>
          {onWeatherOnly && <button type="button" className="underline mt-2" onClick={onWeatherOnly}>Use weather-only view</button>}
        </div>
      )}
    </div>
  );
}
