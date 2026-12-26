import type { FlightCategory } from './brief-score';

export type WeatherDriver = {
  id: string;
  title: string;
  detail: string;
};

export function buildWeatherDrivers(input: {
  originIata: string;
  destIata: string;
  originCategory: FlightCategory;
  destCategory: FlightCategory;
  advisoriesComplete?: boolean;
  hazards: Array<{ type: string; hazard: string; severity: string }>;
}): WeatherDriver[] {
  const drivers: WeatherDriver[] = [];

  const missing = [];
  if (input.originCategory === 'UNKNOWN') missing.push(input.originIata);
  if (input.destCategory === 'UNKNOWN') missing.push(input.destIata);
  if (missing.length) {
    drivers.push({
      id: 'missing-metar',
      title: 'Airport conditions unavailable',
      detail: `No usable flight category for ${missing.join(' or ')}.`,
    });
  }
  if (input.advisoriesComplete === false) {
    drivers.push({
      id: 'missing-advisories',
      title: 'Advisory coverage incomplete',
      detail: 'Some SIGMET or AIRMET reports may be missing.',
    });
  }

  if (input.originCategory !== 'VFR' && input.originCategory !== 'UNKNOWN') {
    drivers.push({
      id: 'origin-cat',
      title: `${input.originIata} is ${input.originCategory}`,
      detail: `Departure airport flight category is ${input.originCategory} from the latest METAR.`,
    });
  }
  if (input.destCategory !== 'VFR' && input.destCategory !== 'UNKNOWN') {
    drivers.push({
      id: 'dest-cat',
      title: `${input.destIata} is ${input.destCategory}`,
      detail: `Arrival airport flight category is ${input.destCategory} from the latest METAR.`,
    });
  }

  for (const h of input.hazards.slice(0, 4)) {
    drivers.push({
      id: `haz-${h.type}-${h.hazard}`,
      title: `${h.type}: ${h.hazard}`,
      detail: `Severity ${h.severity}. Advisory intersects the approximate great-circle corridor.`,
    });
  }

  if (drivers.length === 0) {
    drivers.push({
      id: 'clear',
      title: 'No major weather drivers flagged',
      detail: 'Both ends report VFR and no corridor advisories matched the buffer.',
    });
  }

  return drivers;
}
