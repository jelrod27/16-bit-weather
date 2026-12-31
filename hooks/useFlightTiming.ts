import { useEffect, useState } from 'react';

import type { AirlineSchedule } from '@/lib/services/airline-schedule';
import type { FiledRoute } from '@/lib/services/filed-route';
import type { FlightTimeZones } from '@/lib/aviation/airport-time-zones';
import type { AirportData } from '@/lib/services/flight-lookup-service';

interface FlightTiming extends FlightTimeZones {
  originAirport: AirportData | null;
  destinationAirport: AirportData | null;
  origin: string;
  destination: string;
  canCheckSchedule?: boolean;
  schedule?: AirlineSchedule;
  filed?: FiledRoute | null;
  departed: string;
  estimatedArrival: string | null;
  fetchedAt: string;
}

type Leg = Pick<FlightTiming, 'origin' | 'destination' | 'originAirport' | 'destinationAirport' | 'filed'>;

function sameAirport(a: AirportData | null, b: AirportData | null) {
  return a?.icao === b?.icao && a?.iata === b?.iata && a?.name === b?.name
    && a?.lat === b?.lat && a?.lon === b?.lon;
}

function flightKey(callsign: string, timing: FlightTiming) {
  return [callsign, timing.origin, timing.destination, timing.departed].join('/');
}

// Each aircraft/callsign selection owns a fresh panel. A position update must
// never issue another plan lookup. Recheck on the provider's five-minute cycle.
export function useFlightTiming(selected: string | null) {
  const callsign = selected && /^[A-Z0-9]{2,8}$/.test(selected) ? selected : null;
  const [reading, setReading] = useState<{
    callsign: string;
    timing: FlightTiming | null;
    attempt: number;
    error?: 'limited' | 'unavailable';
  }>();
  const [attempt, setAttempt] = useState(0);
  const current = reading?.callsign === callsign ? reading : undefined;
  const timing = current?.timing;
  // Keep the last known endpoints separate from the live clock. They let the
  // panel reject a conflicting standing route even after timing expires.
  const [leg, setLeg] = useState<Leg>();
  // Keep the live clocks visible during a manual retry for this aircraft.
  useEffect(() => () => setReading(undefined), [callsign]);
  useEffect(() => {
    if (!callsign) return;
    let pending: AbortController | undefined;
    let checked = -Infinity;
    const refresh = async () => {
      if (document.hidden || Date.now() - checked < 300_000) return;
      checked = Date.now();
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      // Skip the discarded mount during Strict Mode effect replay.
      await Promise.resolve();
      if (controller.signal.aborted) return;
      try {
        const response = await fetch(`/api/aviation/aircraft/timing?callsign=${callsign}&filed=1`, {
          signal: controller.signal,
        });
        const data: FlightTiming | null = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;
        if (data) {
          const { origin, destination, originAirport, destinationAirport, filed } = data;
          // The same route text and FAA cycle produce the same fixes. A new
          // timestamp or ETA alone must not refit the user's map.
          setLeg(previous => previous?.origin === origin && previous.destination === destination
            && previous.filed?.text === filed?.text && previous.filed?.cycle === filed?.cycle
            && sameAirport(previous.originAirport, originAirport) && sameAirport(previous.destinationAirport, destinationAirport)
            ? previous : { origin, destination, originAirport, destinationAirport, filed });
        }
        const error = response.status === 429 ? 'limited' : !response.ok || data?.filed === null ? 'unavailable' : undefined;
        setReading({ callsign, timing: data, attempt, error });
      } catch {
        if (!controller.signal.aborted) setReading({ callsign, timing: null, attempt, error: 'unavailable' });
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [callsign, attempt]);

  // Show the clocks first. A changing ETA or position must not spend another
  // schedule request. Remember misses too, until the user explicitly retries.
  const [lookup, setLookup] = useState<{ leg: string; result: AirlineSchedule | null }>();
  const legKey = callsign && timing?.canCheckSchedule ? flightKey(callsign, timing) : null;
  const result = lookup?.leg === legKey ? lookup.result : undefined;
  useEffect(() => {
    if (!callsign || !legKey || result !== undefined) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ callsign, schedule: '1' });
    const loadSchedule = async () => {
      let schedule: AirlineSchedule | undefined;
      try {
        const response = await fetch('/api/aviation/aircraft/timing?' + params, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const data: FlightTiming | null = response.ok ? await response.json() : null;
        if (data && flightKey(callsign, data) === legKey) schedule = data.schedule;
      } catch {
        // Keep the live clocks and offer a retry when the comparison fails.
      }
      if (!controller.signal.aborted) setLookup({ leg: legKey, result: schedule ?? null });
    };
    void loadSchedule();
    return () => controller.abort();
  }, [callsign, legKey, result]);

  return {
    timing: callsign ? timing : null,
    leg,
    routeStatus: !callsign || timing?.filed ? undefined
      : current?.attempt !== attempt ? 'loading' : current.error ?? 'missing',
    retryRoute: () => setAttempt(value => value + 1),
    schedule: result ?? undefined,
    scheduleMissing: result === null,
    retrySchedule: () => setLookup(undefined),
  };
}
