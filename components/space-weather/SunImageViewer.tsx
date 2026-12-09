/**
 * 16-Bit Weather Platform - Sun Image Viewer Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Displays solar imagery with wavelength selector.
 * Images are fetched via /api/space-weather/sdo-image proxy which
 * sources from NOAA SWPC SUVI (primary) with NASA SDO fallback.
 */

'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sun, RefreshCw, Maximize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { themeTokens } from '@/lib/theme-tokens';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

interface Wavelength {
  id: string;
  name: string;
  description: string;
  color: string;
  /** Wavelength param for the SDO proxy API */
  wavelengthParam: string;
}

const WAVELENGTHS: Wavelength[] = [
  {
    id: '171',
    name: '171 Å',
    description: 'Corona (600,000K)',
    color: 'text-yellow-500',
    wavelengthParam: '0171',
  },
  {
    id: '195',
    name: '195 Å',
    description: 'Corona / Flare (1.2M K)',
    color: 'text-green-500',
    wavelengthParam: '0193',
  },
  {
    id: '304',
    name: '304 Å',
    description: 'Chromosphere (50,000K)',
    color: 'text-orange-500',
    wavelengthParam: '0304',
  },
  {
    id: '131',
    name: '131 Å',
    description: 'Flare (10 MK)',
    color: 'text-teal-400',
    wavelengthParam: '0131',
  },
  {
    id: '284',
    name: '284 Å',
    description: 'Active Regions',
    color: 'text-blue-500',
    wavelengthParam: '0284',
  },
  {
    id: '094',
    name: '094 Å',
    description: 'Hot Corona (6 MK)',
    color: 'text-emerald-400',
    wavelengthParam: '0094',
  },
  {
    id: 'HMI',
    name: 'HMI',
    description: 'Sunspots (Visible)',
    color: 'text-gray-300',
    wavelengthParam: 'HMIIF',
  },
  {
    id: 'LASCOC2',
    name: 'LASCO C2',
    description: 'Inner Corona (1.5-6 R☉)',
    color: 'text-red-400',
    wavelengthParam: 'LASCOC2',
  },
  {
    id: 'LASCOC3',
    name: 'LASCO C3',
    description: 'Outer Corona (3.5-30 R☉)',
    color: 'text-indigo-400',
    wavelengthParam: 'LASCOC3',
  },
];

const MAX_RETRIES = 2;

function buildProxyUrl(wavelengthParam: string, cacheBust: number): string {
  return `/api/space-weather/sdo-image?wavelength=${wavelengthParam}&t=${cacheBust}`;
}

interface SunImageViewerProps {
  className?: string;
}

export default function SunImageViewer({ className }: SunImageViewerProps): React.ReactElement {
  const themeClasses = themeTokens.weather;
  const [selectedWavelength, setSelectedWavelength] = useState<Wavelength>(WAVELENGTHS[0]);
  const [isLoading, setIsLoading] = useState(true);
  // Initialize to null to avoid hydration mismatch
  const [requestMeta, setRequestMeta] = useState<{ at: Date; exactBust: boolean } | null>(null);
  const lastUpdate = requestMeta?.at ?? null;
  const [imageError, setImageError] = useState(false);
  const [showFullsize, setShowFullsize] = useState(false);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [imageSource, setImageSource] = useState('');
  const [actualBand, setActualBand] = useState('');

  // Set initial time on client mount and auto-refresh every 5 minutes
  useEffect(() => {
    setRequestMeta({ at: new Date(), exactBust: false });
    const interval = setInterval(() => {
      setRequestMeta({ at: new Date(), exactBust: false });
      setIsLoading(true);
      retryCountRef.current = 0;
    }, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  const handleImageLoad = useCallback(() => {
    setIsLoading(false);
    setImageError(false);
    retryCountRef.current = 0;
  }, []);

  const handleImageError = useCallback(() => {
    if (retryCountRef.current < MAX_RETRIES) {
      retryCountRef.current += 1;
      // Retry after a short delay
      retryTimerRef.current = setTimeout(() => {
        setRequestMeta({ at: new Date(), exactBust: true });
      }, 1500 * retryCountRef.current);
    } else {
      setIsLoading(false);
      setImageError(true);
    }
  }, []);

  const handleRefresh = () => {
    setRequestMeta({ at: new Date(), exactBust: true });
    setIsLoading(true);
    setImageError(false);
    retryCountRef.current = 0;
  };

  // Read metadata from the successful image source, including 195 → 193 Å fallback.
  useEffect(() => {
    if (!requestMeta) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setIsLoading(true);
    setImageError(false);
    setImageUrl('');
    setImageSource('');
    setActualBand('');
    const cacheBust = requestMeta.exactBust
      ? requestMeta.at.getTime()
      : Math.floor(requestMeta.at.getTime() / 300_000);
    const load = async () => {
      try {
        const response = await fetch(buildProxyUrl(selectedWavelength.wavelengthParam, cacheBust), { signal: controller.signal });
        if (!response.ok) throw new Error('Solar image unavailable');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImageSource(response.headers.get('X-Source') || 'Solar imagery');
        setActualBand(response.headers.get('X-Wavelength') || '');
        setImageUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) handleImageError();
      }
    };
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [selectedWavelength, requestMeta, handleImageError]);
  const bandName = /^\d+$/.test(actualBand) ? `${Number(actualBand)} Å` : selectedWavelength.name;

  return (
    <>
      <Card className={cn('container-primary', themeClasses.background, className)}>
        <CardHeader className="border-b border-subtle py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className={cn('text-lg font-mono font-bold flex flex-wrap items-center gap-2', themeClasses.headerText)}>
              <Sun className="w-5 h-5 text-orange-500" />
              SUN VIEWER
              <span className="text-xs px-2 py-0.5 bg-primary/10 text-foreground rounded">
                {imageSource || 'SOLAR IMAGERY'}
              </span>
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRefresh}
                aria-label="Refresh solar image"
                disabled={isLoading}
                className="font-mono text-xs"
              >
                <RefreshCw className={cn('w-4 h-4', isLoading && 'animate-spin')} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowFullsize(true)}
                ref={expandButtonRef}
                aria-label="Expand solar image"
                className="font-mono text-xs"
              >
                <Maximize2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 space-y-4">
          {/* Sun Image */}
          <div className="relative aspect-square w-full max-w-md mx-auto bg-black rounded-lg overflow-hidden">
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-muted">
                <div className={cn('text-sm font-mono', themeClasses.text)}>
                  ACQUIRING SOLAR DATA...
                </div>
              </div>
            )}
            {imageError && (
              <div className="absolute inset-0 flex items-center justify-center bg-muted">
                <div className="text-center">
                  <div className="text-[var(--sw-danger)] font-mono text-sm">SIGNAL LOST</div>
                  <div className={cn('text-xs font-mono mt-1', themeClasses.text, 'opacity-60')}>
                    Solar imagery unavailable
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleRefresh}
                    className="mt-2 font-mono text-xs"
                  >
                    RETRY
                  </Button>
                </div>
              </div>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {imageUrl && <img
              src={imageUrl}
              width={1024}
              height={1024}
              alt={`Sun in ${bandName}`}
              className={cn(
                'w-full h-full object-contain',
                isLoading && 'opacity-0',
                imageError && 'opacity-0'
              )}
              onLoad={handleImageLoad}
              onError={handleImageError}
            />}

            {/* Wavelength info overlay */}
            <div className="absolute bottom-2 left-2 right-2 flex justify-between items-end">
              <div className={cn('text-xs font-mono px-2 py-1 bg-black/70 rounded', selectedWavelength.color)}>
                {bandName}
              </div>
              <div className="text-xs font-mono px-2 py-1 bg-black/70 rounded text-white">
                {selectedWavelength.description}
              </div>
            </div>
          </div>

          {/* Wavelength Selector */}
          <div className="grid grid-cols-4 gap-2">
            {WAVELENGTHS.map((wavelength) => (
              <button
                key={wavelength.id}
                type="button"
                aria-label={`View ${wavelength.id} solar image (${wavelength.name})`}
                aria-pressed={selectedWavelength.id === wavelength.id}
                onClick={() => {
                  setSelectedWavelength(wavelength);
                  setRequestMeta({ at: new Date(), exactBust: false });
                  setIsLoading(true);
                  setImageError(false);
                  retryCountRef.current = 0;
                }}
                className={cn(
                  'p-2 card-inner font-mono text-xs transition-all duration-200 rounded',
                  selectedWavelength.id === wavelength.id
                    ? 'ring-2 ring-primary bg-primary/10'
                    : 'hover:bg-muted',
                  'text-foreground'
                )}
                data-testid={`wavelength-${wavelength.id}`}
              >
                {wavelength.id}
              </button>
            ))}
          </div>

          {/* Client request time, not image acquisition time. */}
          <div className={cn('text-xs font-mono text-center', themeClasses.text, 'opacity-70')}>
            Last requested: {lastUpdate ? lastUpdate.toISOString().slice(11, 19) + 'Z' : '--:--:--'}
          </div>
        </CardContent>
      </Card>

      {/* Fullsize Modal */}
      <Dialog open={showFullsize} onOpenChange={setShowFullsize}>
        <DialogContent
          className="max-w-4xl max-h-[95vh] overflow-y-auto"
          onCloseAutoFocus={event => {
            event.preventDefault();
            expandButtonRef.current?.focus();
          }}
        >
          <DialogTitle>Solar image</DialogTitle>
          <DialogDescription>{bandName} — {selectedWavelength.description}</DialogDescription>
            {imageUrl && !imageError ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={imageUrl}
                alt={`Sun in ${bandName} (expanded)`}
                width={1024}
                height={1024}
                className="w-full max-h-[70vh] object-contain"
              />
            ) : (
              <div role="status" className="font-mono text-sm text-foreground">
                {imageError ? 'Solar imagery unavailable' : 'ACQUIRING SOLAR DATA...'}
              </div>
            )}
        </DialogContent>
      </Dialog>
    </>
  );
}
