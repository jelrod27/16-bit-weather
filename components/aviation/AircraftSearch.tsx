'use client';

import { useState } from 'react';
import { trackingCallsign } from '@/lib/aviation/airlines';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Aircraft } from '@/lib/aviation/aircraft-types';

export type AircraftSearchProps = {
  onFound: (aircraft: Aircraft) => void;
  onError?: (message: string) => void;
  className?: string;
  initialQuery?: string;
};

export default function AircraftSearch({
  onFound,
  onError,
  className,
  initialQuery = '',
}: AircraftSearchProps) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const q = trackingCallsign(query);
    if (!q) {
      onError?.('Enter a callsign or flight ident (e.g. UAL2096)');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/aviation/aircraft/callsign?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as { aircraft?: Aircraft[]; error?: string };
      if (!res.ok) {
        onError?.(data.error ?? 'Search failed');
        return;
      }
      const hit = data.aircraft?.find(aircraft => aircraft.callsign === q);
      if (!hit) {
        onError?.(`No live aircraft found for ${q}`);
        return;
      }
      onFound(hit);
    } catch (err) {
      console.error('[AircraftSearch]', err);
      onError?.('Search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={cn('flex gap-2', className)}
      data-testid="aircraft-search"
    >
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder="Flight or callsign (UA2096)"
        className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-card px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        spellCheck={false}
        autoComplete="off"
        aria-label="Flight callsign"
        data-testid="aircraft-search-input"
      />
      <button
        type="button"
        disabled={loading}
        onClick={() => void submit()}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 font-mono text-sm font-bold uppercase tracking-wider',
          'bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50',
        )}
        data-testid="aircraft-search-submit"
      >
        <Search className="hidden h-4 w-4 sm:block" aria-hidden />
        {loading ? 'Searching…' : 'Track'}
      </button>
    </div>
  );
}
