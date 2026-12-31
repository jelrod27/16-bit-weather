import { useEffect, useState } from 'react';

import type { FlightTimeZones } from '@/lib/aviation/airport-time-zones';
import type { AirportData } from '@/lib/services/flight-lookup-service';

interface FlightTiming extends FlightTimeZones {
  originAirport: AirportData | null;
  destinationAirport: AirportData | null;
  origin: string;
  destination: string;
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
  return { timing: callsign ? timing : null, leg };
}
