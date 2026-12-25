/**
 * 16-Bit Weather Platform - GFS Model Viewer Page
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Displays full-size GFS model graphics with download and info options.
 */

'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { HomeLink } from '@/components/home-link';
import { ArrowLeft, Download, ExternalLink, Info, Radar, RefreshCw } from 'lucide-react';
import { themeTokens } from '@/lib/theme-tokens';
import { cn } from '@/lib/utils';

interface PageProps {
  params: Promise<{
    region: string;
    run: string;
  }>;
}

const RUNS = ['00z', '06z', '12z', '18z'] as const;
const REGION_KEYS = ['us', 'conus', 'eus', 'wus', 'tropatl', 'epac'] as const;

// Region display names
const REGION_NAMES: Record<string, string> = {
  us: 'Americas / CONUS',
  wus: 'West Coast',
  eus: 'East Coast',
  tropatl: 'Tropical Atlantic',
  epac: 'Eastern Pacific',
  conus: 'Continental US',
};

// Region descriptions
const REGION_DESCRIPTIONS: Record<string, string> = {
  us: 'North America weather model showing mean sea level pressure and precipitation',
  wus: 'Western United States regional forecast showing mean sea level pressure and precipitation',
  eus: 'Eastern United States regional forecast showing mean sea level pressure and precipitation',
  tropatl: 'Tropical Atlantic region showing mean sea level pressure and precipitation for hurricane development',
  epac: 'Eastern Pacific tropical weather potential showing mean sea level pressure and precipitation',
  conus: 'Continental United States showing mean sea level pressure and precipitation',
};

function formatCurrentUtcTime(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} UTC`;
}

export default function GFSModelPage({ params }: PageProps) {
  const resolvedParams = React.use(params);
  const { region, run } = resolvedParams;
  const themeClasses = themeTokens.card;

  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [utcNow, setUtcNow] = useState<string | null>(null);

  // Reset viewer state when navigating across region/run params
  useEffect(() => {
    setImageLoaded(false);
    setImageError(false);
    setRetryCount(0);
  }, [region, run]);

  // Populate current UTC time on client only to prevent SSR hydration mismatches
  useEffect(() => {
    const updateClock = () => setUtcNow(formatCurrentUtcTime(new Date()));
    updateClock();
    const timer = setInterval(updateClock, 60_000);
    return () => clearInterval(timer);
  }, []);

  // Construct proxy image URL
  const imageUrl = retryCount > 0
    ? `/api/gfs-image?run=${run}&region=${region}&retry=${retryCount}`
    : `/api/gfs-image?run=${run}&region=${region}`;

  // Format run time
  const formatRunTime = (runStr: string): string => {
    const hour = runStr.replace('z', '');
    return `${hour}:00 UTC`;
  };

  // Get region info
  const regionName = REGION_NAMES[region] || region.toUpperCase();
  const regionDescription = REGION_DESCRIPTIONS[region] || 'GFS model forecast';
  const runTime = formatRunTime(run);

  // Handle download
  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = `/api/gfs-image?run=${run}&region=${region}`;
    link.download = `gfs_${region}_${run}.gif`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleRetry = () => {
    setImageError(false);
    setImageLoaded(false);
    setRetryCount((count) => count + 1);
  };

  return (
    <div className={cn('min-h-screen bg-background text-foreground')}>
      {/* Header */}
      <header className={cn('border-b-2 border-border', themeClasses.background)}>
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <HomeLink />
            <Link
              href="/news"
              className={cn(
                'inline-flex items-center gap-2 px-4 py-2 border-2 border-border rounded font-mono text-sm font-bold uppercase',
                'transition-all duration-200 hover:border-primary/40 hover:scale-105',
                themeClasses.accentText
              )}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to News</span>
            </Link>

            {/* Title */}
            <h1
              className={cn(
                'font-mono font-bold text-xl md:text-2xl',
                themeClasses.headerText
              )}
            >
              GFS Model Viewer
            </h1>

            {/* Download button */}
            <button
              type="button"
              onClick={handleDownload}
              className={cn(
                'inline-flex items-center gap-2 px-4 py-2 border-2 border-border rounded font-mono text-sm font-bold uppercase',
                'transition-all duration-200 hover:border-primary/40 hover:scale-105',
                themeClasses.accentText
              )}
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Download</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="container mx-auto px-4 py-8">
        {/* Model info card */}
        <div className={cn('border-2 border-border rounded-lg p-6 mb-6', themeClasses.background)}>
          <div className="flex items-start justify-between flex-wrap gap-4">
            <div className="flex-1 min-w-[240px]">
              <h2 className={cn('font-mono font-bold text-2xl mb-2', themeClasses.headerText)}>
                {regionName}
              </h2>
              <p className={cn('font-mono text-sm mb-4', themeClasses.text)}>
                {regionDescription}
              </p>
              <div className="flex items-center gap-4 flex-wrap">
                <div className={cn('font-mono text-sm', themeClasses.text)}>
                  <span className="opacity-70">Model Run:</span>{' '}
                  <span className={cn('font-bold', themeClasses.accentText)}>{runTime}</span>
                </div>
                <div className={cn('font-mono text-sm', themeClasses.text)}>
                  <span className="opacity-70">Source:</span>{' '}
                  <span className="font-bold">NOAA GFS</span>
                </div>
              </div>
              <p className={cn('font-mono text-xs mt-3', themeClasses.mutedText)}>
                {utcNow ? `Current UTC: ${utcNow} · ` : ''}
                Typical NOAA MAG cycle lag: ~3.5–4h post-init.
              </p>
            </div>

            {/* Info box */}
            <div
              className={cn(
                'flex items-start gap-2 p-4 border-2 border-border rounded-md max-w-md bg-muted/30'
              )}
            >
              <Info className={cn('w-5 h-5 mt-0.5 flex-shrink-0', themeClasses.accentText)} />
              <div className={cn('font-mono text-xs', themeClasses.text)}>
                <p className="mb-2">
                  GFS models update 4 times daily at 00Z, 06Z, 12Z, and 18Z UTC.
                </p>
                <p>
                  Images show mean sea level pressure (MSLP) and precipitation forecasts.
                </p>
              </div>
            </div>
          </div>

          {/* Compact Run & Region switchers */}
          <div className="mt-6 pt-5 border-t border-border space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className={cn('font-mono text-xs uppercase tracking-wider shrink-0', themeClasses.mutedText)}>
                Run Cycle
              </span>
              <nav aria-label="GFS run cycle" className="flex flex-wrap gap-2">
                {RUNS.map((r) => {
                  const isActive = run === r;
                  return (
                    <Link
                      key={r}
                      href={`/gfs-model/${region}/${r}`}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'px-3 py-1 rounded border font-mono text-xs font-bold uppercase transition-colors',
                        isActive
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-muted/30 text-foreground hover:border-primary/40 hover:text-primary'
                      )}
                    >
                      {r.toUpperCase()}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className={cn('font-mono text-xs uppercase tracking-wider shrink-0', themeClasses.mutedText)}>
                Region
              </span>
              <nav aria-label="GFS region" className="flex flex-wrap gap-2">
                {REGION_KEYS.map((key) => {
                  const isActive = region === key;
                  return (
                    <Link
                      key={key}
                      href={`/gfs-model/${key}/${run}`}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'px-3 py-1 rounded border font-mono text-xs transition-colors',
                        isActive
                          ? 'border-primary bg-primary/15 text-primary font-bold'
                          : 'border-border bg-muted/30 text-foreground hover:border-primary/40 hover:text-primary'
                      )}
                    >
                      {REGION_NAMES[key]}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* Radar CTA contrasting 6h synoptic GFS runs with 15m CONUS future radar */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 rounded-md border border-primary/40 bg-muted/30 p-3">
              <p className={cn('font-mono text-xs', themeClasses.text)}>
                GFS updates on 6-hour synoptic cycles for continental patterns. For storm-scale timing, inspect high-resolution 15-minute CONUS future radar.
              </p>
              <Link
                href="/radar"
                className="inline-flex items-center gap-2 shrink-0 rounded border border-primary/40 bg-primary/10 px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/20 transition-colors"
              >
                <Radar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Live &amp; 3h HRRR Future Radar →</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Image viewer */}
        <div
          className={cn(
            'border-2 border-border rounded-lg overflow-hidden',
            themeClasses.background
          )}
        >
          <div className="relative w-full" style={{ minHeight: '600px' }}>
            {!imageLoaded && !imageError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <RefreshCw className={cn('w-12 h-12 animate-spin mb-4', themeClasses.accentText)} />
                <p className={cn('font-mono text-sm', themeClasses.text)}>
                  Loading GFS model...
                </p>
              </div>
            )}

            {imageError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-8">
                <div
                  className={cn(
                    'border-2 border-border rounded-lg bg-muted/30 p-8 text-center max-w-md'
                  )}
                >
                  <Info className={cn('w-12 h-12 mx-auto mb-4', themeClasses.accentText)} />
                  <h3 className={cn('font-mono font-bold text-lg mb-2', themeClasses.headerText)}>
                    Model Unavailable
                  </h3>
                  <p className={cn('font-mono text-sm mb-4', themeClasses.text)}>
                    This GFS model run may not be available yet. Models update 4 times daily (~3.5–4h post-init).
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleRetry}
                      className={cn(
                        'inline-flex items-center gap-2 px-4 py-2 border-2 border-primary/40 rounded font-mono text-sm font-bold uppercase',
                        'bg-primary/10 hover:bg-primary/20 transition-colors',
                        themeClasses.accentText
                      )}
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Retry</span>
                    </button>
                    <Link
                      href="/news"
                      className={cn(
                        'inline-flex items-center gap-2 px-4 py-2 border-2 border-border rounded font-mono text-sm font-bold uppercase',
                        'hover:border-primary/40 transition-colors',
                        themeClasses.accentText
                      )}
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Back to News</span>
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <Image
                key={imageUrl}
                src={imageUrl}
                alt={`GFS Model - ${regionName} (${runTime})`}
                width={1200}
                height={800}
                className={cn(
                  'w-full h-auto transition-opacity duration-300',
                  imageLoaded ? 'opacity-100' : 'opacity-0'
                )}
                onLoad={() => setImageLoaded(true)}
                onError={() => setImageError(true)}
                unoptimized
                priority
              />
            )}
          </div>
        </div>

        {/* Footer info */}
        <div className="mt-6 flex items-center justify-between flex-wrap gap-4">
          <p className={cn('font-mono text-xs', themeClasses.text, 'opacity-70')}>
            Data Source: NOAA Global Forecast System (GFS) - Public Domain
          </p>
          <a
            href="https://mag.ncep.noaa.gov/"
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'inline-flex items-center gap-2 font-mono text-xs',
              themeClasses.accentText,
              'hover:underline'
            )}
          >
            <span>Visit NOAA MAG</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </main>
    </div>
  );
}
