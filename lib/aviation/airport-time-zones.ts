// Server lookup only. Clients receive the two zone names, never the full index.
import codesByZone from '@/data/aviation/airport-zones.json';

export interface FlightTimeZones {
  departureTimeZone?: string | null;
  arrivalTimeZone?: string | null;
}

const zones = new Map<string, string>();
for (const [zone, codes] of Object.entries(codesByZone)) {
  for (const code of codes.split(' ')) zones.set(code, zone);
}

export function flightTimeZones(origin: string | null, destination: string | null): Required<FlightTimeZones> {
  return {
    departureTimeZone: origin ? zones.get(origin) ?? null : null,
    arrivalTimeZone: destination ? zones.get(destination) ?? null : null,
  };
}
