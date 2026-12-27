/**
 * 16-Bit Weather Platform - Space Weather Charts Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 */

'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Satellite } from 'lucide-react';
import { cn } from '@/lib/utils';
import { themeTokens } from '@/lib/theme-tokens';
import {
  ResponsiveContainer,
  LineChart,
  AreaChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { chartSeries, xrayChartSeries } from '@/lib/space-weather/chart-series';
import { swpcTimeTagMs } from '@/lib/space-weather/time-tag';

type TimeRange = '30M' | '1H' | '2H' | '6H' | '24H' | '7D';

interface DataPoint {
  timestamp: number;
  value: number | null;
}

interface ChartConfig {
  id: string;
  title: string;
  unit: string;
  color: string;
  source: 'plasma' | 'proton' | 'magnetometer' | 'xray';
  fieldPath: string;
  zeroLine?: boolean;
  logScale?: boolean;
  colorWhenNegative?: string;
}

interface ChartDataSets {
  plasma: Record<string, unknown>[];
  proton: Record<string, unknown>[];
  magnetometer: Record<string, unknown>[];
  xray: Record<string, unknown>[];
}

/**
 * `fieldPath` names the key our own route emits, not NOAA's. The plasma route
 * renames `bz_gsm`/`by_gsm`/`bx_gsm` to bare `bz`/`by`/`bx` and the
 * magnetometer route lowercases `Hp` to `hp` while building their series;
 * these configs had kept the upstream spellings, so four charts read undefined
 * even once the response envelope was unwrapped correctly.
 */
const CHART_CONFIGS: ChartConfig[] = [
  {
    id: 'bz',
    title: 'Bz Component',
    unit: 'nT',
    color: 'var(--sw-info)',
    source: 'plasma',
    fieldPath: 'bz',
    zeroLine: true,
    colorWhenNegative: 'var(--sw-danger)',
  },
  {
    id: 'goes-hp',
    title: 'GOES Magnetometer Hp',
    unit: 'nT',
    color: 'var(--sw-purple)',
    source: 'magnetometer',
    fieldPath: 'hp',
  },
  {
    id: 'speed',
    title: 'Solar Wind Speed',
    unit: 'km/s',
    color: 'var(--sw-success)',
    source: 'plasma',
    fieldPath: 'speed',
  },
  {
    id: 'density',
    title: 'Proton Density',
    unit: 'p/cm\u00B3',
    color: 'var(--sw-warning)',
    source: 'plasma',
    fieldPath: 'density',
  },
  {
    id: 'bx',
    title: 'Bx Component',
    unit: 'nT',
    color: 'var(--sw-orange)',
    source: 'plasma',
    fieldPath: 'bx',
    zeroLine: true,
  },
  {
    id: 'by',
    title: 'By Component',
    unit: 'nT',
    color: 'var(--sw-purple)',
    source: 'plasma',
    fieldPath: 'by',
    zeroLine: true,
  },
  {
    id: 'bt',
    title: 'Bt Total Field',
    unit: 'nT',
    color: 'var(--sw-info)',
    source: 'plasma',
    fieldPath: 'bt',
  },
  {
    id: 'temperature',
    title: 'Temperature',
    unit: 'K',
    color: 'var(--sw-danger)',
    source: 'plasma',
    fieldPath: 'temperature',
  },
  {
    id: 'xray',
    title: 'X-ray Flux',
    unit: 'W/m\u00B2',
    color: 'var(--sw-warning)',
    source: 'xray',
    fieldPath: 'flux',
    logScale: true,
  },
  {
    id: 'proton',
    title: 'Proton Flux',
    unit: 'pfu',
    color: 'var(--sw-orange)',
    source: 'proton',
    fieldPath: 'flux',
    logScale: true,
  },
];

const TIME_RANGES: { label: string; value: TimeRange }[] = [
  { label: '30M', value: '30M' },
  { label: '1H', value: '1H' },
  { label: '2H', value: '2H' },
  { label: '6H', value: '6H' },
  { label: '24H', value: '24H' },
  { label: '7D', value: '7D' },
];

const FEED_NAMES: Record<ChartConfig['source'], string> = {
  plasma: 'Solar wind plasma',
  proton: 'GOES proton flux',
  magnetometer: 'GOES magnetometer',
  xray: 'GOES X-ray flux',
};

/** Bound both response headers and JSON parsing, even if abort is ignored. */
async function fetchChartData(url: string): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    // Finish before the next scheduled poll so one hung feed cannot stall it.
    timer = setTimeout(() => {
      reject(new Error('Space weather feed request timed out'));
      controller.abort();
    }, 30_000);
  });

  try {
    return await Promise.race([
      fetch(url, { signal: controller.signal }).then(response => {
        if (!response.ok) throw new Error(`Space weather feed fetch failed: ${response.status}`);
        return response.json();
      }),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function getMinutesForRange(range: TimeRange): number {
  switch (range) {
    case '30M': return 30;
    case '1H': return 60;
    case '2H': return 120;
    case '6H': return 360;
    case '24H': return 1440;
    case '7D': return 10080;
  }
}

function filterByRange(
  data: Record<string, unknown>[],
  range: TimeRange
): Record<string, unknown>[] {
  const minutes = getMinutesForRange(range);
  const now = Date.now();
  const cutoff = now - minutes * 60 * 1000;
  return data.filter((d) => {
    // swpcTimeTagMs, not `new Date(tag)`: SWPC tags omit the zone but mean UTC,
    // and a bare parse resolves them in the *viewer's* timezone. East of UTC
    // that shifts every point earlier than it really is, so a reader in Berlin
    // picking the 30m range saw empty charts.
    const ms = swpcTimeTagMs(d.time);
    return Number.isFinite(ms) && ms >= cutoff && ms <= now;
  });
}

function extractTimeSeries(
  rawData: Record<string, unknown>[],
  fieldPath: string,
  range: TimeRange
): DataPoint[] {
  const filtered = filterByRange(rawData, range);
  return filtered.map((d) => {
    const raw = d[fieldPath];
    const val = typeof raw === 'number' ? raw : typeof raw === 'string' ? parseFloat(raw) : null;
    const time = new Date(swpcTimeTagMs(d.time));
    return {
      timestamp: time.getTime(),
      value: val !== null && Number.isFinite(val) ? (val as number) : null,
    };
  }).sort((a, b) => a.timestamp - b.timestamp);
}

function getStats(points: DataPoint[]): { current: number | null; max: number | null; min: number | null } {
  const valid = points.filter((p) => p.value !== null).map((p) => p.value as number);
  if (valid.length === 0) return { current: null, max: null, min: null };
  return {
    current: valid[valid.length - 1],
    max: Math.max(...valid),
    min: Math.min(...valid),
  };
}

function formatValue(value: number | null, logScale?: boolean): string {
  if (value === null) return '--';
  if (logScale) {
    if (value === 0) return '0';
    const exp = Math.floor(Math.log10(Math.abs(value)));
    const mantissa = value / Math.pow(10, exp);
    return `${mantissa.toFixed(1)}e${exp}`;
  }
  if (Math.abs(value) >= 1000000) return value.toExponential(1);
  if (Math.abs(value) >= 100) return value.toFixed(0);
  if (Math.abs(value) >= 1) return value.toFixed(1);
  return value.toPrecision(3);
}

function formatTickTime(timestamp: number, range: TimeRange): string {
  const d = new Date(timestamp);
  if (range === '7D') {
    return `${(d.getUTCMonth() + 1).toString().padStart(2, '0')}/${d.getUTCDate().toString().padStart(2, '0')}`;
  }
  return `${d.getUTCHours().toString().padStart(2, '0')}:${d.getUTCMinutes().toString().padStart(2, '0')}`;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: { value: number | null }[];
  label?: number;
  unit: string;
  logScale?: boolean;
}

function ChartTooltip({ active, payload, label, unit, logScale }: ChartTooltipProps) {
  if (!active || !payload || !payload.length || label === undefined) return null;
  const d = new Date(label);
  const timeStr = `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, '0')}-${d.getUTCDate().toString().padStart(2, '0')} ${d.getUTCHours().toString().padStart(2, '0')}:${d.getUTCMinutes().toString().padStart(2, '0')} UTC`;
  const val = payload[0].value;

  return (
    <div className="bg-popover border border-border px-3 py-2 font-mono text-xs shadow-lg">
      <div className="text-muted-foreground mb-1">{timeStr}</div>
      <div className="text-popover-foreground font-bold">
        {formatValue(val, logScale)} {unit}
      </div>
    </div>
  );
}

interface ChartCardProps {
  config: ChartConfig;
  data: DataPoint[];
  range: TimeRange;
  sourceFailed: boolean;
}

function ChartCard({ config, data, range, sourceFailed }: ChartCardProps) {
  const stats = useMemo(() => getStats(data), [data]);
  const { title, unit, color, zeroLine, logScale, colorWhenNegative } = config;

  const observed = data.filter(point => point.value !== null);
  const coverage = observed.length > 0 ? `${new Date(observed[0].timestamp).toISOString().slice(0, 16).replace('T', ' ')} – ${new Date(observed[observed.length - 1].timestamp).toISOString().slice(0, 16).replace('T', ' ')}` : null;
  const useAreaChart = !!colorWhenNegative && zeroLine;

  return (
    <div className="border border-border rounded bg-transparent p-3 font-mono">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs font-bold uppercase text-muted-foreground truncate">
          {title}
        </div>
        <div className="flex items-center gap-2 text-xs shrink-0">
          <span style={{ color }} className="font-bold">
            {formatValue(stats.current, logScale)} {unit}
          </span>
        </div>
      </div>

      <div className="flex gap-3 text-[10px] text-muted-foreground mb-2">
        <span>
          MAX: <span className="text-muted-foreground">{formatValue(stats.max, logScale)}</span>
        </span>
        <span>
          MIN: <span className="text-muted-foreground">{formatValue(stats.min, logScale)}</span>
        </span>
      </div>

      {coverage && <p className="text-[10px] text-muted-foreground mb-2">Observed UTC: {coverage}</p>}
      <div className="h-40">
        {observed.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
            {sourceFailed ? 'Feed unavailable' : 'No data available'}
          </div>
        ) : useAreaChart ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
              <defs>
                <linearGradient id={`grad-${config.id}-pos`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="timestamp"
                type="number"
                domain={['dataMin', 'dataMax']}
                tickFormatter={(t: number) => formatTickTime(t, range)}
                tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }}
                stroke="hsl(var(--border))"
              />
              <YAxis
                tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }}
                stroke="hsl(var(--border))"
                width={40}
              />
              <Tooltip content={<ChartTooltip unit={unit} logScale={logScale} />} />
              <ReferenceLine y={0} stroke="#666" strokeDasharray="4 2" />
              <Area
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={1.5}
                fill={`url(#grad-${config.id}-pos)`}
                connectNulls={false}
                dot={false}
                activeDot={{ r: 3, fill: color }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="timestamp"
                type="number"
                domain={['dataMin', 'dataMax']}
                tickFormatter={(t: number) => formatTickTime(t, range)}
                tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }}
                stroke="hsl(var(--border))"
              />
              <YAxis
                tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }}
                stroke="hsl(var(--border))"
                width={40}
                scale={logScale ? 'log' : 'auto'}
                domain={logScale ? ['auto', 'auto'] : undefined}
                allowDataOverflow={logScale}
              />
              <Tooltip content={<ChartTooltip unit={unit} logScale={logScale} />} />
              {zeroLine && <ReferenceLine y={0} stroke="#666" strokeDasharray="4 2" />}
              <Line
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={1.5}
                dot={false}
                connectNulls={false}
                activeDot={{ r: 3, fill: color }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export default function SpaceWeatherCharts() {
  const themeClasses = themeTokens.weather;

  const [range, setRange] = useState<TimeRange>('2H');
  const [datasets, setDatasets] = useState<ChartDataSets>({
    plasma: [],
    proton: [],
    magnetometer: [],
    xray: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failedSources, setFailedSources] = useState<ChartConfig['source'][]>([]);

  const fetchGeneration = useRef(0);
  const fetchPending = useRef(false);
  const fetchData = useCallback(async (selectedRange: TimeRange, background = false) => {
    // A slow foreground load must finish before polling can supersede it.
    // Foreground range changes can still replace an in-flight background fetch.
    if (background && fetchPending.current) return;
    const generation = ++fetchGeneration.current;
    fetchPending.current = true;
    if (!background) {
      setIsLoading(true);
      setError(null);
    }

    try {
      const results = await Promise.allSettled([
        fetchChartData(`/api/space-weather/plasma?range=${selectedRange.toLowerCase()}`),
        fetchChartData('/api/space-weather/proton-flux'),
        fetchChartData('/api/space-weather/magnetometer'),
        fetchChartData('/api/space-weather/xray-flux'),
      ]);

      if (generation !== fetchGeneration.current) return;
      const allFailed = results.every((r) => r.status === 'rejected');
      if (background && allFailed) {
        setError('Failed to refresh space weather data. Any previous observations shown may be out of date.');
        return;
      }
      // Each route answers with a `{ data, source }` envelope, so the series
      // has to be unwrapped rather than read off the response body.
      setDatasets({
        plasma: chartSeries(results[0]),
        proton: chartSeries(results[1]),
        magnetometer: chartSeries(results[2]),
        xray: xrayChartSeries(results[3]),
      });

      const sources: ChartConfig['source'][] = ['plasma', 'proton', 'magnetometer', 'xray'];
      const failed = sources.filter((_, index) => results[index].status === 'rejected');
      setFailedSources(failed);
      setError(allFailed
        ? 'Failed to fetch space weather data. Please try again.'
        : failed.length > 0
          ? `Space weather feeds unavailable: ${failed.map(source => FEED_NAMES[source]).join(', ')}. Other available feeds are shown.`
          : null);
    } catch (err) {
      if (generation !== fetchGeneration.current) return;
      console.error('[SpaceWeatherCharts]', err);
      setError('An unexpected error occurred while fetching data.');
    } finally {
      if (generation === fetchGeneration.current) {
        fetchPending.current = false;
        setIsLoading(false);
      }
    }
  }, []);

  const invalidateFetch = useCallback(() => { fetchGeneration.current++; }, []);
  useEffect(() => {
    void fetchData(range);
    const timer = setInterval(() => { void fetchData(range, true); }, 60_000);
    return () => { clearInterval(timer); invalidateFetch(); };
  }, [range, fetchData, invalidateFetch]);

  const chartDataMap = useMemo(() => {
    const map: Record<string, DataPoint[]> = {};
    for (const config of CHART_CONFIGS) {
      const rawData = datasets[config.source];
      map[config.id] = extractTimeSeries(rawData, config.fieldPath, range);
    }
    return map;
  }, [datasets, range]);

  return (
    <div className={cn('space-y-4', themeClasses.background)}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <Satellite className="w-5 h-5 text-[var(--sw-info)]" />
          <h2 className={cn('text-lg font-mono font-bold uppercase', themeClasses.headerText)}>
            Space Weather Charts
          </h2>
        </div>

        <div className="flex gap-1 font-mono text-xs">
          {TIME_RANGES.map((tr) => (
            <button
              key={tr.value}
              onClick={() => setRange(tr.value)}
              className={cn(
                'px-2.5 py-1.5 border transition-colors rounded-sm',
                range === tr.value
                  ? 'bg-cyan-500/20 border-cyan-500 text-[var(--sw-info)]'
                  : 'border-gray-600 text-muted-foreground hover:border-gray-400 hover:text-muted-foreground'
              )}
              aria-pressed={range === tr.value}
              aria-label={`Set time range to ${tr.label}`}
            >
              {tr.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs font-mono text-muted-foreground">Selected range is a display limit. Each chart shows its available observation window; feeds may cover less than 24H or 7D.</p>
      <div className="text-[10px] font-mono text-muted-foreground flex items-center gap-1.5">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-500" />
        Solar wind at L1: Earth arrival depends on wind speed and propagation
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="border border-border rounded bg-transparent p-3 h-56 flex items-center justify-center"
            >
              <div className="text-muted-foreground font-mono text-xs animate-pulse">
                Loading...
              </div>
            </div>
          ))}
        </div>
      )}

      {error && !isLoading && (
        <div role="alert" className="border border-red-500/50 rounded bg-red-500/10 p-4 text-center">
          <div className="text-[var(--sw-danger)] font-mono text-sm">{error}</div>
          <button
            onClick={() => fetchData(range)}
            className="mt-2 text-xs font-mono text-[var(--sw-info)] hover:text-[var(--sw-info)] underline"
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CHART_CONFIGS.map((config) => (
            <ChartCard
              key={config.id}
              config={config}
              data={chartDataMap[config.id] ?? []}
              range={range}
              sourceFailed={failedSources.includes(config.source)}
            />
          ))}
        </div>
      )}

      <div className={cn(
        'text-center text-[10px] font-mono py-2 border-t border-gray-700',
        themeClasses.text,
        'opacity-100'
      )}>
        DATA: NOAA SWPC RTSW, GOES MAGNETOMETER, GOES X-RAY SENSOR, GOES PROTON SENSOR
      </div>
    </div>
  );
}
