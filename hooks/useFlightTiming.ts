import { useEffect, useState } from 'react';

import type { AirlineSchedule } from '@/lib/services/airline-schedule';
import type { FlightTimeZones } from '@/lib/aviation/airport-time-zones';
import type { AirportData } from '@/lib/services/flight-lookup-service';

interface FlightTiming extends FlightTimeZones {
  originAirport: AirportData | null;
  destinationAirport: AirportData | null;
  origin: string;
  destination: string;
  canCheckSchedule?: boolean;
  schedule?: AirlineSchedule;
  departed: string;
  estimatedArrival: string | null;
  fetchedAt: string;
}

type Leg = Pick<FlightTiming, 'origin' | 'destination' | 'originAirport' | 'destinationAirport'>;

function sameAirport(a: AirportData | null, b: AirportData | null) {
  return a?.icao === b?.icao && a?.iata === b?.iata && a?.name === b?.name
    && a?.lat === b?.lat && a?.lon === b?.lon;
}

// Each aircraft/callsign selection owns a fresh panel. A position update must
// never issue another plan lookup. Recheck on the provider's five-minute cycle.
export function useFlightTiming(callsign: string | null) {
  const [timing, setTiming] = useState<FlightTiming | null>();
  // Keep the last known endpoints separate from the live clock. They let the
  // panel reject a conflicting standing route even after timing expires.
  const [leg, setLeg] = useState<Leg>();
  useEffect(() => {
    if (!callsign || !/^[A-Z0-9]{2,8}$/.test(callsign)) return;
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
        const response = await fetch(`/api/aviation/aircraft/timing?callsign=${callsign}`, {
          signal: controller.signal,
        });
        const data: FlightTiming | null = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;
        if (data) {
          const { origin, destination, originAirport, destinationAirport } = data;
          // A new timestamp alone must not refit the user's map.
          setLeg(previous => previous?.origin === origin && previous.destination === destination
            && sameAirport(previous.originAirport, originAirport) && sameAirport(previous.destinationAirport, destinationAirport)
            ? previous : { origin, destination, originAirport, destinationAirport });
        }
        setTiming(data);
      } catch {
        if (!controller.signal.aborted) setTiming(null);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      pending?.abort();
      setTiming(undefined);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [callsign]);
  // Keep the requested timetable across ETA refreshes, but never reuse it
  // when the operating number moves on to a different flight.
  const [lookup, setLookup] = useState<{
    leg: string;
    result: AirlineSchedule | 'loading' | 'missing';
  }>();
  const legKey = timing && [callsign, timing.origin, timing.destination, timing.departed].join('/');
  const status = lookup?.leg === legKey ? lookup?.result : undefined;
  async function checkSchedule() {
    if (!callsign || !timing?.canCheckSchedule || !legKey || status === 'loading') return;
    setLookup({ leg: legKey, result: 'loading' });
    let schedule: AirlineSchedule | undefined;
    try {
      const params = new URLSearchParams({ callsign, schedule: '1' });
      const response = await fetch('/api/aviation/aircraft/timing?' + params, { signal: AbortSignal.timeout(15000) });
      const data: FlightTiming | null = response.ok ? await response.json() : null;
      if (data && data.origin === timing.origin && data.destination === timing.destination && data.departed === timing.departed) {
        schedule = data.schedule;
      }
    } catch {
      // Keep showing the current clocks if the optional comparison fails.
    }
    setLookup(previous => previous?.leg === legKey ? { leg: legKey, result: schedule ?? 'missing' } : previous);
  }
  const schedule = typeof status === 'object' ? status : undefined;
  return { timing: callsign ? timing : null, leg, schedule, checkSchedule, scheduleStatus: status };
}
