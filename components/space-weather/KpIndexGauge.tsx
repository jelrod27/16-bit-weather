/**
 * 16-Bit Weather Platform - Kp Index Gauge Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Visual gauge for Planetary K-index (0-9 geomagnetic activity)
 */

'use client';

import { viewlineFor, isValidKp } from '@/lib/space-weather/kp-scale';
import { Activity, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { themeTokens } from '@/lib/theme-tokens';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export interface KpIndexData {
  current: {
    value: number;
    timeTag: string;
    isEstimate?: true;
  };
  forecast: {
    expected: number;
    maxExpected: number;
    /**
     * Three-hour blocks the average covers. The parser now returns whatever
     * lies ahead rather than a fixed eight, so the heading has to be derived
     * or it claims 24 hours over a six-hour window.
     */
    blocks?: number;
  } | null;
}

interface KpIndexGaugeProps {
  data: KpIndexData | null;
  isLoading?: boolean;
}

function getKpColor(kp: number): string {
  if (kp < 2) return 'bg-green-500';
  if (kp < 4) return 'bg-green-400';
  if (kp < 5) return 'bg-yellow-500';
  if (kp < 6) return 'bg-orange-500';
  if (kp < 7) return 'bg-red-500';
  if (kp < 8) return 'bg-red-600';
  return 'bg-purple-500';
}

// Keep every class literal so Tailwind includes these readable value tiles.
function getKpValueColor(kp: number): string {
  if (kp < 4) return 'bg-green-800';
  if (kp < 5) return 'bg-yellow-800';
  if (kp < 6) return 'bg-orange-800';
  if (kp < 8) return 'bg-red-800';
  return 'bg-purple-800';
}

function getActivityLevel(kp: number): { text: string; color: string } {
  if (kp < 2) return { text: 'QUIET', color: 'text-[var(--sw-success)]' };
  if (kp < 4) return { text: 'UNSETTLED', color: 'text-[var(--sw-success)]' };
  if (kp < 5) return { text: 'ACTIVE', color: 'text-[var(--sw-warning)]' };
  if (kp < 6) return { text: 'G1 MINOR STORM', color: 'text-[var(--sw-orange)]' };
  if (kp < 7) return { text: 'G2 MODERATE STORM', color: 'text-[var(--sw-orange)]' };
  if (kp < 8) return { text: 'G3 STRONG STORM', color: 'text-[var(--sw-danger)]' };
  if (kp < 9) return { text: 'G4 SEVERE STORM', color: 'text-[var(--sw-danger)]' };
  return { text: 'G5 EXTREME STORM', color: 'text-[var(--sw-purple)]' };
}

export default function KpIndexGauge({ data, isLoading = false }: KpIndexGaugeProps): React.ReactElement {
  const themeClasses = themeTokens.weather;

  if (isLoading) {
    return (
      <Card className={cn('container-primary', themeClasses.background)}>
        <CardHeader className={'border-b border-subtle py-3'}>
          <CardTitle className={cn('text-lg font-mono font-bold', themeClasses.headerText)}>
            Kp INDEX
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <div className="animate-pulse space-y-4">
            <div className="h-16 bg-gray-700 rounded" />
            <div className="h-4 bg-gray-700 rounded w-3/4" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!isValidKp(data?.current?.value)) {
    return <Card className="container-primary"><CardContent className="p-4 font-mono text-sm">Kp unavailable. Aurora guidance cannot be estimated.</CardContent></Card>;
  }
  const currentKp = data.current.value;
  const activity = getActivityLevel(currentKp);
  const viewline = viewlineFor(currentKp)!;
  const auroraVisibility = `Approx. ${viewline.latitude}°N — ${viewline.places}. Visibility depends on longitude, darkness and local conditions.`;

  return (
    <Card className={cn('container-primary', themeClasses.background)}>
      <CardHeader className={'border-b border-subtle py-3'}>
        <CardTitle className={cn('text-lg font-mono font-bold flex items-center gap-2', themeClasses.headerText)}>
          <Activity className="w-5 h-5 text-[var(--sw-warning)]" />
          Kp INDEX
          <span className={cn('text-xs px-2 py-0.5 border', activity.color, 'border-current bg-current/10')}>
            {activity.text}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-4">
        <div className="flex items-center gap-4">
          <div data-testid="kp-current-value" className={cn(
            'w-20 h-20 flex items-center justify-center text-4xl font-bold font-mono rounded-lg border-4',
            getKpValueColor(currentKp),
            'text-white border-white/30'
          )}>
            {currentKp.toFixed(0)}
          </div>
          <div className="flex-1">
            <div className={cn('text-sm font-mono font-bold mb-1', activity.color)}>
              {activity.text}
            </div>
            <div className={cn('text-xs font-mono', themeClasses.text, 'opacity-80')}>
              {data.current.isEstimate ? 'NOAA running Kp estimate' : 'Geomagnetic Activity'}
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs font-mono">
            <span className={themeClasses.text}>0</span>
            <span className={themeClasses.text}>9</span>
          </div>
          <div className="h-4 bg-gray-800 rounded-full overflow-hidden flex">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => (
              <div
                key={level}
                className={cn(
                  'flex-1 transition-all duration-500',
                  level <= Math.round(currentKp) ? getKpColor(level) : 'bg-gray-700',
                  level === Math.round(currentKp) && 'animate-pulse'
                )}
              />
            ))}
          </div>
          <div className="flex justify-between text-xs font-mono">
            <span className="text-[var(--sw-success)]">Quiet</span>
            <span className="text-[var(--sw-warning)]">Active</span>
            <span className="text-[var(--sw-danger)]">Storm</span>
          </div>
        </div>

        <div className={'p-3 card-inner rounded'}>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="w-4 h-4 text-[var(--sw-success)]" />
            <span className={cn('text-xs font-mono font-bold', themeClasses.headerText)}>
              APPROXIMATE NORTHERN VIEWLINE
            </span>
          </div>
          <div className={cn('text-xs font-mono', themeClasses.text)}>
            {auroraVisibility}
          </div>
        </div>

        {data?.forecast && (
          <div className={'p-3 card-inner rounded'}>
            <div className={cn('text-xs font-mono font-bold mb-1', themeClasses.headerText)}>
              NEXT 24H OUTLOOK · {data.forecast.blocks ?? 8} THREE-HOUR BLOCKS
            </div>
            <div className="flex justify-between items-center">
              <div className={cn('text-xs font-mono', themeClasses.text)}>
                Expected: <span className="font-bold">{data.forecast.expected.toFixed(1)}</span>
              </div>
              <div className={cn('text-xs font-mono', themeClasses.text)}>
                Max: <span className={cn('font-bold', getActivityLevel(data.forecast.maxExpected).color)}>
                  {data.forecast.maxExpected.toFixed(0)}
                </span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
