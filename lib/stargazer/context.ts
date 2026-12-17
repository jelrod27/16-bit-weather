import { formatCoordinateParam, parseCoordinatePair } from '@/lib/utils/coordinates';

export type StargazerEquipment = 'eyes' | 'binoculars' | 'telescope';

export interface StargazerCoordinates { lat: number; lon: number }

export interface StargazerContext {
  coordinates: StargazerCoordinates | null;
  invalidCoordinates: boolean;
  label: string;
  at: number | null;
  invalidTime?: boolean;
  equipment: StargazerEquipment;
  timeZone?: string;
  from: 'start' | 'targets' | 'sky';
}

/** Read a finite numeric coordinate in decimal or exponent notation; reject malformed shared links. */
export function parseStargazerCoordinates(lat: string | null, lon: string | null): StargazerCoordinates | null {
  return parseCoordinatePair(lat, lon);
}

export function isStargazerTimeZone(value: string | null | undefined): value is string {
  if (!value) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true; } catch { return false; }
}

export function readStargazerContext(params: Pick<URLSearchParams, 'get'>): StargazerContext {
  const lat = params.get('lat');
  const lon = params.get('lon');
  const coordinates = parseStargazerCoordinates(lat, lon);
  const rawTime = params.get('at');
  const instant = rawTime && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(rawTime) ? Date.parse(rawTime) : NaN;
  const canonicalTime = rawTime?.length === 20 ? rawTime.replace('Z', '.000Z') : rawTime;
  const equipment = params.get('equipment');
  const zone = params.get('tz');
  const rawFrom = params.get('from');
  const from: StargazerContext['from'] =
    rawFrom === 'targets' || rawFrom === 'sky' ? rawFrom : 'start';
  return {
    coordinates, invalidCoordinates: (lat !== null || lon !== null) && !coordinates,
    label: (params.get('q') ?? '').replace(/[\r\n\x00-\x1f\x7f\u2028\u2029]+/g, ' ').trim().slice(0, 200),
    at: Number.isFinite(instant) && new Date(instant).toISOString() === canonicalTime ? instant : null,
    invalidTime: rawTime !== null && !(Number.isFinite(instant) && new Date(instant).toISOString() === canonicalTime),
    equipment: equipment === 'binoculars' || equipment === 'telescope' ? equipment : 'eyes',
    timeZone: isStargazerTimeZone(zone) ? zone : undefined,
    from,
  };
}

/** Only constructs internal Stargazer destinations and allowlisted context. */
export function getStargazerHref(
  context: StargazerContext,
  destination: { objectId?: string; catalog?: boolean; tab?: string } = {},
): string {
  const params = new URLSearchParams();
  if (
    context.coordinates &&
    Number.isFinite(context.coordinates.lat) &&
    Number.isFinite(context.coordinates.lon) &&
    Math.abs(context.coordinates.lat) <= 90 &&
    Math.abs(context.coordinates.lon) <= 180
  ) {
    params.set('lat', formatCoordinateParam(context.coordinates.lat));
    params.set('lon', formatCoordinateParam(context.coordinates.lon));
  }
  if (context.label) params.set('q', context.label);
  if (isStargazerTimeZone(context.timeZone)) params.set('tz', context.timeZone);
  if (context.at !== null && Number.isFinite(context.at) && Number.isFinite(new Date(context.at).getTime())) {
    params.set('at', new Date(context.at).toISOString());
  }
  const path = destination.objectId ? `/stargazer/objects/${encodeURIComponent(destination.objectId)}`
    : destination.catalog ? '/stargazer/objects' : '/stargazer';
  const tab = destination.tab && ['start', 'conditions', 'sky', 'targets', 'events', 'launches'].includes(destination.tab)
    ? `#${destination.tab}` : '';
  // Match the catalog's static links after hydration when no observing plan is set.
  if ((destination.objectId || destination.catalog) && !params.size &&
      context.equipment === 'eyes' && context.from === 'start') {
    return path + tab;
  }
  params.set('equipment', context.equipment);
  params.set('from', context.from);
  return `${path}?${params}${tab}`;
}

/** Public shares omit the place label and round to a 0.1-degree grid; local links retain precision. */
export function getStargazerShareHref(context: StargazerContext): string {
  const valid =
    context.coordinates &&
    Number.isFinite(context.coordinates.lat) &&
    Number.isFinite(context.coordinates.lon) &&
    Math.abs(context.coordinates.lat) <= 90 &&
    Math.abs(context.coordinates.lon) <= 180;
  const coordinates = valid && context.coordinates ? {
    lat: Number(formatCoordinateParam(context.coordinates.lat, 1)),
    lon: Number(formatCoordinateParam(context.coordinates.lon, 1)),
  } : null;
  return getStargazerHref({ ...context, coordinates, label: '' });
}

/** Includes a date and UTC offset so repeated DST hours remain distinguishable. */
export function formatObservingTime(instant: number, timeZone?: string): string {
  if (!Number.isFinite(instant)) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: isStargazerTimeZone(timeZone) ? timeZone : 'UTC', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'shortOffset',
  }).format(instant);
}
