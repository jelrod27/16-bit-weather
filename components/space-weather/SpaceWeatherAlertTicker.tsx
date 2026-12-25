/**
 * 16-Bit Weather Platform - Space Weather Alert Ticker Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Scrolling ticker for space weather alerts (similar to aviation AlertTicker)
 */

'use client';

import React, { useState, useRef, useEffect } from 'react';
import { AlertTriangle, Info, Zap, Radio, Globe, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTimeAgo } from '@/lib/format-time-ago';
import { themeTokens } from '@/lib/theme-tokens';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export interface SpaceWeatherAlert {
  id: string;
  type: 'watch' | 'warning' | 'alert' | 'summary' | 'message';
  severity: 'info' | 'minor' | 'moderate' | 'strong' | 'severe' | 'extreme';
  title: string;
  issuedAt: string;
  summary: string;
}

interface SpaceWeatherAlertTickerProps {
  alerts: SpaceWeatherAlert[];
  isLoading?: boolean;
  unavailable?: boolean;
}

// Get icon based on alert type
function getAlertIcon(type: SpaceWeatherAlert['type']) {
  switch (type) {
    case 'warning':
    case 'alert':
      return AlertTriangle;
    case 'watch':
      return Zap;
    case 'summary':
      return Globe;
    default:
      return Info;
  }
}

// Get color based on severity - using semantic terminal colors
function getSeverityColors(severity: SpaceWeatherAlert['severity']): string {
  switch (severity) {
    case 'extreme':
      return 'text-[var(--sw-purple)] bg-purple-500/10 border-purple-500';
    case 'severe':
      return 'text-[var(--sw-danger)] bg-red-500/10 border-red-500';
    case 'strong':
      return 'text-[var(--sw-orange)] bg-orange-500/10 border-orange-500';
    case 'moderate':
      return 'text-[var(--sw-warning)] bg-yellow-500/10 border-yellow-500';
    case 'minor':
      return 'text-[var(--sw-warning)] bg-yellow-500/10 border-yellow-500';
    default:
      return 'text-[var(--sw-info)] bg-cyan-500/10 border-cyan-500';
  }
}

export default function SpaceWeatherAlertTicker({ alerts, isLoading = false, unavailable = false }: SpaceWeatherAlertTickerProps): React.ReactElement {
  const themeClasses = themeTokens.weather;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAutoScrolling, setIsAutoScrolling] = useState(true);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Initialize time on client mount and update every minute for "time ago" display
  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Reset currentIndex if it goes out of bounds when alerts array changes
  useEffect(() => {
    if (alerts.length > 0 && currentIndex >= alerts.length) {
      setCurrentIndex(0);
    }
  }, [alerts.length, currentIndex]);

  // Auto-scroll alerts
  useEffect(() => {
    if (isAutoScrolling && alerts.length > 1) {
      intervalRef.current = setInterval(() => {
        setCurrentIndex((prev) => (prev + 1) % alerts.length);
      }, 5000);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isAutoScrolling, alerts.length]);

  const goToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % alerts.length);
    setIsAutoScrolling(false);
  };

  const goToPrev = () => {
    setCurrentIndex((prev) => (prev - 1 + alerts.length) % alerts.length);
    setIsAutoScrolling(false);
  };

  if (isLoading) {
    return (
      <Card className={cn('container-primary', themeClasses.background)}>
        <CardHeader className={'border-b border-subtle py-3'}>
          <CardTitle className={cn('text-lg font-mono font-bold flex items-center gap-2', themeClasses.headerText)}>
            <AlertTriangle className="w-5 h-5 text-[var(--sw-warning)]" />
            RECENT NOAA MESSAGES
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <div className="animate-pulse h-20 bg-gray-800 rounded" />
        </CardContent>
      </Card>
    );
  }

  if (alerts.length === 0) {
    return (
      <Card className={cn('container-primary', themeClasses.background)}>
        <CardHeader className={'border-b border-subtle py-3'}>
          <CardTitle className={cn('text-lg font-mono font-bold flex items-center gap-2', themeClasses.headerText)}>
            <Radio className="w-5 h-5 text-muted-foreground" />
            RECENT NOAA MESSAGES
            <span className="text-xs px-2 py-0.5 bg-muted text-muted-foreground rounded">
              {unavailable ? 'UNAVAILABLE' : 'NO MESSAGES'}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <div className={cn('text-center font-mono text-sm', themeClasses.text)}>
            {unavailable
              ? 'NOAA messages are temporarily unavailable. Check the official bulletin for current alert status.'
              : 'No recent messages available. This does not establish current alert status.'}
          </div>
        </CardContent>
      </Card>
    );
  }

  const currentAlert = alerts[currentIndex] ?? alerts[0];
  const Icon = getAlertIcon(currentAlert.type);
  const severityColors = getSeverityColors(currentAlert.severity);

  return (
    <Card className={cn('container-primary', themeClasses.background)} data-testid="alert-ticker">
      <CardHeader className={'border-b border-subtle py-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className={cn('text-lg font-mono font-bold flex flex-wrap items-center gap-2', themeClasses.headerText)}>
            <AlertTriangle className="w-5 h-5 text-[var(--sw-warning)]" />
            RECENT NOAA MESSAGES
            <span className={cn('text-xs px-2 py-0.5 border', severityColors)}>
              {alerts.length} RECENT
            </span>
          </CardTitle>
          {alerts.length > 1 && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={goToPrev} aria-label="Previous NOAA message">
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className={cn('text-xs font-mono', themeClasses.text)}>
                {currentIndex + 1}/{alerts.length}
              </span>
              <Button
                variant="ghost" size="sm"
                onClick={() => setIsAutoScrolling(value => !value)}
                aria-label={isAutoScrolling ? 'Pause message rotation' : 'Resume message rotation'}
              >
                {isAutoScrolling ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </Button>
              <Button variant="ghost" size="sm" onClick={goToNext} aria-label="Next NOAA message">
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-4">
        <div className={cn('p-4 border-2', severityColors)}>
          {/* Alert Header */}
          <div className="flex items-start justify-between gap-4 mb-2">
            <div className="flex items-center gap-2">
              <Icon className={cn('w-5 h-5 shrink-0', severityColors.split(' ')[0])} />
              <div>
                <span className={cn('text-xs font-mono uppercase font-bold', severityColors.split(' ')[0])}>
                  {currentAlert.type}
                </span>
                <span className={cn('text-xs font-mono uppercase ml-2', themeClasses.text)}>
                  {currentAlert.severity}
                </span>
              </div>
            </div>
            <span className={cn('text-xs font-mono', themeClasses.text, 'opacity-70')}>
              {currentTime && Number.isFinite(Date.parse(currentAlert.issuedAt)) ? formatTimeAgo(currentAlert.issuedAt, { now: currentTime.getTime() }) : 'Issue time unavailable'}
            </span>
          </div>

          {/* Alert Title */}
          <div className={cn('font-mono text-sm font-bold mb-2', themeClasses.text)}>
            {currentAlert.title}
          </div>

          {/* Alert Summary */}
          <div className={cn('font-mono text-xs', themeClasses.text, 'opacity-90 line-clamp-3')}>
            {currentAlert.summary}
          </div>
        </div>

        <p className="mt-3 text-xs font-mono text-muted-foreground">
          Messages may be expired or superseded. Check the <a href="https://www.swpc.noaa.gov/products/alerts-watches-and-warnings" target="_blank" rel="noopener noreferrer" className="underline">official NOAA bulletin</a> for validity.
        </p>
        {/* Progress indicators */}
        {alerts.length > 1 && (
          <div className="flex flex-wrap justify-center gap-1 mt-3" aria-label="Choose NOAA message">
            {alerts.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Show NOAA message ${index + 1}`}
                aria-current={index === currentIndex ? 'true' : undefined}
                onClick={() => {
                  setCurrentIndex(index);
                  setIsAutoScrolling(false);
                }}
                className={cn(
                  'flex h-11 w-11 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary hover:bg-muted'
                )}
              >
                <span aria-hidden="true" className={cn('h-2 rounded-full', index === currentIndex ? 'bg-primary w-4' : 'bg-muted-foreground w-2')} />
              </button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
