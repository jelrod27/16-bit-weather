/**
 * 16-Bit Weather Platform - Solar Flare Timeline Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Scrollable timeline of recent solar flare events from NASA DONKI
 * Color-coded by flare classification (A/B/C/M/X)
 */

'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Zap, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { themeTokens } from '@/lib/theme-tokens';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface SolarFlareTimelineProps {
  className?: string;
}

interface FlareEvent {
  id: string;
  beginTime: string;
  peakTime: string;
  endTime: string;
  classification: string;
  classLetter: string;
  classNumber: number;
  sourceLocation: string;
  activeRegion: number | null;
  instruments: string[];
  linkedCME: boolean;
}

interface FlareSummary {
  total: number;
  byClass: { X: number; M: number; C: number; B: number };
  strongestFlare: string;
  withCME: number;
}

interface FlareApiResponse {
  events: FlareEvent[];
  summary: FlareSummary;
  updatedAt: string;
  error?: string;
}

function getClassColors(classLetter: string): { text: string; bg: string; border: string } {
  switch (classLetter) {
    case 'X':
      return { text: 'text-[var(--sw-danger)]', bg: 'bg-red-500/20', border: 'border-red-500' };
    case 'M':
      return { text: 'text-[var(--sw-orange)]', bg: 'bg-orange-500/20', border: 'border-orange-500' };
    case 'C':
      return { text: 'text-[var(--sw-info)]', bg: 'bg-cyan-500/20', border: 'border-cyan-500' };
    case 'B':
    case 'A':
    default:
      return { text: 'text-muted-foreground', bg: 'bg-gray-500/20', border: 'border-gray-500' };
  }
}

// Format time in local timezone (e.g., "04:35 AM PDT")
function formatLocalTime(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  });
}

// Format date (e.g., "Mar 28")
function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export default function SolarFlareTimeline({ className }: SolarFlareTimelineProps): React.ReactElement {
  const themeClasses = themeTokens.weather;

  const [events, setEvents] = useState<FlareEvent[]>([]);
  const [summary, setSummary] = useState<FlareSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const activeRequest = useRef<AbortController | null>(null);

  const fetchFlares = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    // The server allows two four-second attempts. Leave room for transit,
    // but never let a stalled response keep the timeline loading forever.
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/space-weather/flares', { signal: controller.signal });
      if (!response.ok) throw new Error('Flare catalog unavailable');
      const data: FlareApiResponse = await response.json();
      if (data.error || !Array.isArray(data.events) || !data.summary) {
        throw new Error('Invalid flare catalog response');
      }
      if (activeRequest.current !== controller) return;
      setEvents(data.events);
      setSummary(data.summary);
    } catch {
      if (activeRequest.current !== controller) return;
      setError('NASA flare catalog temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timeout);
      if (activeRequest.current === controller) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFlares();
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [fetchFlares]);

  return (
    <Card className={cn('container-primary', themeClasses.background, className)} data-testid="flare-timeline">
      <CardHeader className="border-b border-subtle py-3">
        <div className="flex items-center justify-between">
          <CardTitle className={cn('text-lg font-mono font-bold flex items-center gap-2', themeClasses.headerText)}>
            <Zap className="w-5 h-5 text-[var(--sw-warning)]" />
            RECENT SOLAR FLARES
            {summary && summary.total > 0 && (
              <span className={cn('text-xs px-2 py-0.5 border', themeClasses.borderColor, themeClasses.accentBg)}>
                {summary.total} in 7 days
              </span>
            )}
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchFlares()}
            disabled={isLoading}
            aria-label="Refresh solar flare catalog"
            className="font-mono text-xs"
            title="Refresh"
          >
            <RefreshCw className={cn('w-4 h-4', isLoading && 'animate-spin')} />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-4">
        {isLoading && (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="animate-pulse flex items-center gap-3">
                <div className="w-14 h-7 bg-gray-700 rounded" />
                <div className="flex-1 h-4 bg-gray-700 rounded" />
              </div>
            ))}
          </div>
        )}

        {!isLoading && error && (
          <div role="alert" className={cn('text-center font-mono text-sm py-6', themeClasses.text, 'opacity-70')}>
            {error}
            {events.length > 0 && <p>Showing previously loaded catalog events.</p>}
          </div>
        )}

        {!isLoading && !error && events.length === 0 && (
          <div className={cn('text-center font-mono text-sm py-6', themeClasses.text, 'opacity-70')}>
            No cataloged flares in the last 7 days
          </div>
        )}

        {!isLoading && events.length > 0 && (
          <div className="max-h-[400px] overflow-y-auto space-y-1 pr-1" data-testid="flare-list">
            {events.map((event) => {
              const colors = getClassColors(event.classLetter);

              return (
                <div
                  key={event.id}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2 rounded transition-colors',
                    'hover:bg-gray-800/50',
                    'font-mono text-xs'
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex items-center justify-center min-w-[56px] px-2 py-1 rounded border font-bold text-sm',
                      colors.text,
                      colors.bg,
                      colors.border
                    )}
                  >
                    {event.classification}
                  </span>

                  <div className="flex-1 flex items-center justify-between gap-2">
                    <span className={cn(themeClasses.text)}>
                      {formatLocalTime(event.peakTime)}
                    </span>
                    <span className={cn(themeClasses.text, 'opacity-100')}>
                      {formatDate(event.peakTime)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!isLoading && summary && summary.total > 0 && (
          <div className={cn(
            'flex items-center justify-between mt-4 pt-3 border-t border-gray-700 font-mono text-xs',
            themeClasses.text,
            'opacity-100'
          )}>
            <div className="flex items-center gap-3">
              {summary.byClass.X > 0 && (
                <span className="text-[var(--sw-danger)]">X: {summary.byClass.X}</span>
              )}
              {summary.byClass.M > 0 && (
                <span className="text-[var(--sw-orange)]">M: {summary.byClass.M}</span>
              )}
              {summary.byClass.C > 0 && (
                <span className="text-[var(--sw-info)]">C: {summary.byClass.C}</span>
              )}
              {summary.byClass.B > 0 && (
                <span className="text-muted-foreground">B: {summary.byClass.B}</span>
              )}
            </div>
            <span>Strongest: {summary.strongestFlare}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
