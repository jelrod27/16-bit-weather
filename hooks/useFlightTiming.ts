import { useEffect, useState } from 'react';

import type { AirportData } from '@/lib/services/flight-lookup-service';

interface FlightTiming {
  originAirport: AirportData | null;
  destinationAirport: AirportData | null;
  origin: string;
  destination: string;
  departed: string;
  estimatedArrival: string | null;
  fetchedAt: string;
}

// Each aircraft/callsign selection owns a fresh panel. A position update must
// never issue another plan lookup. Recheck on the provider's five-minute cycle.
export function useFlightTiming(callsign: string | null): FlightTiming | null | undefined {
  const [timing, setTiming] = useState<FlightTiming | null>();
  useEffect(() => {
    if (!callsign || !/^[A-Z0-9]{2,8}$/.test(callsign)) return;
    const controller = new AbortController();
    let checked = -Infinity;
    const refresh = async () => {
      if (document.hidden || Date.now() - checked < 300_000) return;
      checked = Date.now();
      try {
        const response = await fetch(`/api/aviation/aircraft/timing?callsign=${callsign}`, {
          signal: controller.signal,
        });
        const data = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setTiming(data);
      } catch {
        if (!controller.signal.aborted) setTiming(null);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [callsign]);
  return callsign ? timing : null;
}
