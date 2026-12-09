/**
 * Parse NOAA SWPC real-time solar wind (RTSW) JSON feeds.
 * Legacy `products/solar-wind/plasma-*-day.json` URLs now 404; use
 * `json/rtsw/rtsw_wind_1m.json` and `json/rtsw/rtsw_mag_1m.json`.
 */

import { createTtlCache } from '@/lib/cache/ttl-cache'
import { fetchSwpcJson } from '@/lib/services/swpc-proxy'
import type { FetchWithTimeoutOptions } from '@/lib/fetch-with-timeout'
import { CURRENT_MAX_AGE_MS, isCurrentObservation } from '@/lib/space-weather/freshness'
import { swpcTimeTagMs } from '@/lib/space-weather/time-tag'

export const RTSW_WIND_URL = 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json'
export const RTSW_MAG_URL = 'https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json'

export interface ParsedRtswSolarWind {
  current: SolarWindCurrent
  recent: SolarWindRecentPoint[]
  trend: 'increasing' | 'decreasing' | 'stable'
  available: boolean
}

const PARSED_RTSW_TTL_MS = 2 * 60 * 1000
const PARSED_RTSW_STALE_MS = 5 * 60 * 1000
const PARSED_RTSW_CACHE_KEY = 'parsed-rtsw-solar-wind'

// rtsw_wind_1m.json exceeds Next.js's 2 MB Data Cache limit (~3.5 MB).
// Cache only the parsed ~1 KB summary in-memory with single-flight coalescing
// and a bounded stale fallback so SSR and API routes stay fast.
const parsedRtswCache = createTtlCache<ParsedRtswSolarWind>({
  ttlMs: PARSED_RTSW_TTL_MS,
  staleMs: PARSED_RTSW_STALE_MS,
  maxEntries: 1,
  now: () => Date.now(),
})

export type RtswFeedPair = {
  windJson: unknown | null
  magJson: unknown | null
  windOk: boolean
  magOk: boolean
}

/** Shared RTSW wind+mag fetch used by solar-wind and plasma routes. */
export async function fetchRtswFeeds(
  options: FetchWithTimeoutOptions = {},
): Promise<RtswFeedPair> {
  // rtsw_wind_1m.json is ~3.5 MB (> Next.js 2 MB Data Cache ceiling); default to
  // no-store unless the caller explicitly sets cache/next options.
  const requestOptions: FetchWithTimeoutOptions =
    options.cache !== undefined || options.next !== undefined
      ? options
      : { ...options, cache: 'no-store' }

  const [plasmaResponse, magResponse] = await Promise.allSettled([
    fetchSwpcJson(RTSW_WIND_URL, requestOptions),
    fetchSwpcJson(RTSW_MAG_URL, requestOptions),
  ])

  let windJson: unknown | null = null
  let magJson: unknown | null = null
  let windOk = false
  let magOk = false

  if (plasmaResponse.status === 'fulfilled') {
    windOk = true
    windJson = plasmaResponse.value
  }
  if (magResponse.status === 'fulfilled') {
    magOk = true
    magJson = magResponse.value
  }

  return { windJson, magJson, windOk, magOk }
}

export type SolarWindCurrent = {
  /**
   * Time tag of the row these values came from. Callers used to infer it from
   * the tail of `recent`, which is a different row whenever the newest sample
   * in the feed is not from the active spacecraft — the page then stamped one
   * instrument's timestamp on another's reading.
   */
  timeTag: string;
  speed: number;
  /** Null when the row carried no density (do not invent a quiet 0). */
  density: number | null;
  temperature: number | null;
  /** Null when RTSW mag feed has no usable sample (do not invent quiet 0). */
  bz: number | null;
  bt: number | null;
};

export type SolarWindRecentPoint = {
  timeTag: string;
  speed: number;
  density: number | null;
  bz: number | null;
};

type WindRow = {
  time_tag?: string;
  /** RTSW spacecraft: SOLAR1, DSCOVR, ACE, IMAP. The feed interleaves them. */
  source?: string;
  active?: boolean;
  proton_speed?: number | null;
  proton_density?: number | null;
  proton_temperature?: number | null;
};

type MagRow = {
  time_tag?: string;
  source?: string;
  active?: boolean;
  bz_gsm?: number | null;
  bt?: number | null;
};

function asWindRows(payload: unknown): WindRow[] {
  return Array.isArray(payload) ? (payload as WindRow[]) : [];
}

function asMagRows(payload: unknown): MagRow[] {
  return Array.isArray(payload) ? (payload as MagRow[]) : [];
}

function hasSpeed(row: WindRow): boolean {
  return typeof row.proton_speed === 'number' && Number.isFinite(row.proton_speed) && row.proton_speed > 0;
}

/** Epoch ms for a row's RTSW time tag. */
function rowTimeMs(row: { time_tag?: string }): number {
  return swpcTimeTagMs(row.time_tag);
}

/**
 * The newest row satisfying `usable`, chosen by time tag rather than array
 * position.
 *
 * These feeds are served newest-first, so walking from the end of the array
 * returned the *oldest* sample in the 24-hour window: the hub and the
 * solar-wind and plasma API routes were reporting yesterday's solar wind as
 * current. Reading the time tag is correct whichever way SWPC orders the feed.
 */
function newestBy<T extends { time_tag?: string }>(
  rows: T[],
  usable: (row: T) => boolean,
): T | null {
  let best: T | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    if (!usable(row)) continue;
    const ms = rowTimeMs(row);
    // A row with an unreadable tag still beats having nothing at all.
    const rank = Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
    if (best === null || rank > bestMs) {
      best = row;
      bestMs = rank;
    }
  }
  return best;
}

/**
 * The subset of `rows` produced by the same spacecraft as `reference`.
 *
 * RTSW is a merged feed: SOLAR1, DSCOVR, ACE and IMAP rows are interleaved,
 * one of them flagged `active` as the designated primary, and their readings
 * differ by tens of km/s at the same minute. A series built across all of them
 * is an instrument-switching sawtooth, not a measurement.
 *
 * Falls back to the `active` flag when the feed omits `source`, and to every
 * usable row when neither distinguishes anything, so a format change degrades
 * to the old behaviour rather than to an empty chart.
 */
function sameSourceAs<T extends { source?: string; active?: boolean }>(
  reference: T,
  rows: T[],
  usable: (row: T) => boolean,
): T[] {
  const usableRows = rows.filter(usable);

  if (reference.source) {
    const sameSource = usableRows.filter((row) => row.source === reference.source);
    if (sameSource.length > 0) return sameSource;
  }

  const sameFlag = usableRows.filter((row) => Boolean(row.active) === Boolean(reference.active));
  return sameFlag.length > 0 ? sameFlag : usableRows;
}

/**
 * Rows oldest-first. Rows with an unreadable time tag keep their relative
 * order at the front, so they can never be taken for the newest sample.
 */
function oldestFirst<T extends { time_tag?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const aMs = rowTimeMs(a);
    const bMs = rowTimeMs(b);
    if (!Number.isFinite(aMs) && !Number.isFinite(bMs)) return 0;
    if (!Number.isFinite(aMs)) return -1;
    if (!Number.isFinite(bMs)) return 1;
    return aMs - bMs;
  });
}

/** Prefer active RTSW samples; fall back to any positive speed. */
export function pickLatestWind(rows: WindRow[]): WindRow | null {
  return (
    newestBy(rows, (row) => Boolean(row.active) && hasSpeed(row)) ??
    newestBy(rows, hasSpeed)
  );
}

/** One spacecraft, valid UTC tags, unique instants, oldest first for charts. */
export function selectRtswWindSeries(payload: unknown): WindRow[] {
  const rows = asWindRows(payload).filter(row => row && hasSpeed(row)
    && Number.isFinite(row.proton_speed) && Number.isFinite(rowTimeMs(row)));
  const reference = pickLatestWind(rows);
  if (!reference) return [];
  const selected = reference.source
    ? rows.filter(row => row.source === reference.source)
    : rows.filter(row => !row.source && Boolean(row.active) === Boolean(reference.active));
  const unique = new Map<number, WindRow>();
  for (const row of selected) {
    const time = rowTimeMs(row);
    // Prefer the active record if the source repeats an instant.
    if (!unique.has(time) || row.active) unique.set(time, row);
  }
  return oldestFirst([...unique.values()]);
}

export function pickLatestMag(rows: MagRow[]): MagRow | null {
  const hasField = (row: MagRow) =>
    typeof row.bz_gsm === 'number' && Number.isFinite(row.bz_gsm) && typeof row.bt === 'number' && Number.isFinite(row.bt);
  return (
    newestBy(rows, (row) => Boolean(row.active) && hasField(row)) ??
    newestBy(rows, hasField)
  );
}

export function determineSpeedTrend(values: number[]): 'increasing' | 'decreasing' | 'stable' {
  if (values.length < 2) return 'stable';
  const mid = Math.floor(values.length / 2);
  const first = values.slice(0, mid);
  const second = values.slice(mid);
  const avgFirst = first.reduce((a, b) => a + b, 0) / first.length;
  const avgSecond = second.reduce((a, b) => a + b, 0) / second.length;
  const diff = avgSecond - avgFirst;
  const threshold = Math.abs(avgFirst) * 0.1;
  if (diff > threshold) return 'increasing';
  if (diff < -threshold) return 'decreasing';
  return 'stable';
}

export function parseRtswSolarWind(
  windPayload: unknown,
  magPayload: unknown,
  now?: number,
): ParsedRtswSolarWind {
  // Chronological order once, here, so everything below can rely on it. SWPC
  // serves RTSW newest-first, and the `recent` series and its trend both read
  // the tail of the array as the most recent samples: unsorted, the chart drew
  // the oldest 360 samples and the trend arrow pointed the wrong way.
  const dated = <T extends { time_tag?: string }>(rows: T[]) => rows.filter(row => row
    && Number.isFinite(rowTimeMs(row)) && (now === undefined || rowTimeMs(row) <= now));
  const windRows = oldestFirst(dated(asWindRows(windPayload)));
  const magRows = oldestFirst(dated(asMagRows(magPayload)));
  const latestWind = pickLatestWind(windRows);
  // Join only the wind spacecraft at the same UTC instant. A second source
  // or a nearby minute cannot establish this row's magnetic observation.
  const sameInstantMag = latestWind ? magRows.filter(row => rowTimeMs(row) === rowTimeMs(latestWind)
    && (latestWind.source ? row.source === latestWind.source : !row.source && Boolean(row.active) === Boolean(latestWind.active))) : [];
  const latestMag = pickLatestMag(sameInstantMag);

  if (!latestWind || (now !== undefined && !isCurrentObservation(latestWind.time_tag, CURRENT_MAX_AGE_MS.solarWind, now))) {
    return {
      current: {
        timeTag: '',
        speed: 0,
        density: null,
        temperature: null,
        bz: null,
        bt: null,
      },
      recent: [],
      trend: 'stable',
      available: false,
    };
  }

  // One spacecraft, not three. The feed interleaves every RTSW source — a
  // live sample carried 1433 active SOLAR1 rows against 1350 ACE and 953 IMAP
  // — so filtering on speed alone built a series that alternated instruments
  // reading ~35 km/s apart. The chart drew that sawtooth as solar wind, the
  // trend averaged whichever source happened to land in each half, and 360
  // rows spanned 111 minutes rather than the ~6 hours the label claimed.
  // `active` flags the designated primary, which is the same preference
  // pickLatestWind applies, so the series and `current` stay on one source.
  const series = sameSourceAs(latestWind, windRows, hasSpeed);
  const last360 = series.slice(-360);
  const speedValues: number[] = [];
  const recent: SolarWindRecentPoint[] = [];

  // Align sampling so the newest row is always included (indices …, n-31, n-1).
  const start = last360.length === 0 ? 0 : (last360.length - 1) % 30;
  for (let i = start; i < last360.length; i += 30) {
    const row = last360[i]!;
    const speed = row.proton_speed ?? 0;
    speedValues.push(speed);
    recent.push({
      timeTag: String(row.time_tag ?? ''),
      speed,
      density: typeof row.proton_density === 'number' && Number.isFinite(row.proton_density) && row.proton_density >= 0 ? row.proton_density : null,
      bz: null,
    });
  }

  // Join same-source Bz only at the same UTC instant. Missing field samples
  // remain null, so a chart cannot manufacture a neutral magnetic field.
  if (magRows.length > 0 && recent.length > 0) {
    const magWithBz = magRows.filter(row => (latestWind.source ? row.source === latestWind.source : !row.source && Boolean(row.active) === Boolean(latestWind.active)) && typeof row.bz_gsm === 'number' && Number.isFinite(row.bz_gsm));
    for (const point of recent) {
      const t = swpcTimeTagMs(point.timeTag);
      if (Number.isNaN(t)) continue;
      let best: MagRow | null = null;
      let bestDelta = Infinity;
      for (const m of magWithBz.slice(-400)) {
        const mt = swpcTimeTagMs(m.time_tag);
        if (Number.isNaN(mt)) continue;
        const delta = Math.abs(mt - t);
        if (delta < bestDelta) {
          bestDelta = delta;
          best = m;
        }
      }
      if (best && bestDelta === 0) {
        point.bz = Math.round((best.bz_gsm as number) * 10) / 10;
      }
    }
  }

  const magFresh =
    latestMag &&
    (typeof latestMag.bz_gsm === 'number' || typeof latestMag.bt === 'number');

  return {
    current: {
      timeTag: String(latestWind.time_tag ?? ''),
      speed: Math.round(latestWind.proton_speed ?? 0),
      density:
        typeof latestWind.proton_density === 'number' && Number.isFinite(latestWind.proton_density) && latestWind.proton_density >= 0
          ? Math.round(latestWind.proton_density * 10) / 10
          : null,
      temperature:
        typeof latestWind.proton_temperature === 'number' && Number.isFinite(latestWind.proton_temperature) && latestWind.proton_temperature >= 0
          ? Math.round(latestWind.proton_temperature)
          : null,
      bz:
        magFresh && typeof latestMag?.bz_gsm === 'number'
          ? Math.round(latestMag.bz_gsm * 10) / 10
          : null,
      bt:
        magFresh && typeof latestMag?.bt === 'number'
          ? Math.round(latestMag.bt * 10) / 10
          : null,
    },
    recent: recent.slice(-12),
    trend: determineSpeedTrend(speedValues),
    available: true,
  };
}

function ensureFreshSolarWind(
  snapshot: ParsedRtswSolarWind,
  now = Date.now(),
): ParsedRtswSolarWind {
  if (
    snapshot.available &&
    isCurrentObservation(snapshot.current.timeTag, CURRENT_MAX_AGE_MS.solarWind, now)
  ) {
    return snapshot
  }
  return parseRtswSolarWind(null, null, now)
}

/**
 * Fetch and parse NOAA RTSW solar wind feeds while caching only the compact
 * parsed snapshot in memory (avoids Next.js's 2 MB Data Cache rejection on
 * the ~3.5 MB upstream rtsw_wind_1m.json feed).
 */
export async function loadParsedRtswSolarWind(
  options: FetchWithTimeoutOptions = {},
): Promise<ParsedRtswSolarWind> {
  const existing = parsedRtswCache.get(PARSED_RTSW_CACHE_KEY)
  const shouldForceRefresh =
    existing !== undefined &&
    (!existing.available ||
      !isCurrentObservation(existing.current.timeTag, CURRENT_MAX_AGE_MS.solarWind, Date.now()))

  try {
    const loaded = await parsedRtswCache.load(
      PARSED_RTSW_CACHE_KEY,
      async () => {
        const { windJson, magJson } = await fetchRtswFeeds({
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          ...options,
        })
        const parsed = parseRtswSolarWind(windJson, magJson, Date.now())
        if (!parsed.available) {
          throw new Error('RTSW solar wind feed returned no current sample')
        }
        return parsed
      },
      undefined,
      shouldForceRefresh,
    )
    return ensureFreshSolarWind(loaded, Date.now())
  } catch {
    const stale = parsedRtswCache.getStale(PARSED_RTSW_CACHE_KEY)
    if (stale) {
      const checked = ensureFreshSolarWind(stale, Date.now())
      if (checked.available) return checked
    }
    return parseRtswSolarWind(null, null, Date.now())
  }
}
