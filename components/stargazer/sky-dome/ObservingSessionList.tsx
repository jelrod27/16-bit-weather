'use client';

/**
 * Persistent Tonight's Observing Session Plan & Exporter
 *
 * Lets observers pin stars, planets, deep-sky objects, and satellite passes into a
 * chronologically ordered checklist saved per location in localStorage, with one-click
 * Dome time-jump, Copy Text Plan, and RFC 5545 `.ics` Calendar Export.
 */

import React, { useEffect, useRef, useState } from 'react';
import { CalendarPlus, Check, ClipboardCopy, Clock, Trash2 } from 'lucide-react';
import { formatObservingTime } from '@/lib/stargazer/context';
import {
  buildObservingIcs,
  formatObservingPlanText,
  triggerTextDownload,
  type ObservingSessionItem,
} from '@/lib/stargazer/session-export';
import { cn } from '@/lib/utils';

export interface ObservingSessionListProps {
  items: ReadonlyArray<ObservingSessionItem>;
  locationLabel: string;
  timeZone?: string;
  nightVision: boolean;
  onToggleComplete: (id: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onJumpToTime: (timeMs: number) => void;
}

export default function ObservingSessionList({
  items,
  locationLabel,
  timeZone,
  nightVision,
  onToggleComplete,
  onRemove,
  onClearAll,
  onJumpToTime,
}: ObservingSessionListProps): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const ordered = [...items].sort((a, b) => a.scheduledMs - b.scheduledMs);
  const completedCount = ordered.filter((item) => item.completed).length;

  const handleCopy = async () => {
    if (ordered.length === 0) return;
    const text = formatObservingPlanText(ordered, locationLabel, timeZone);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Fallback: download as plain text if clipboard permission is blocked
      triggerTextDownload('observing-plan.txt', text, 'text/plain;charset=utf-8');
    }
  };

  const handleExportIcs = () => {
    if (ordered.length === 0) return;
    const ics = buildObservingIcs(
      ordered.map((item) => ({
        uid: `session-${item.id}`,
        title: `Observe: ${item.name}`,
        startMs: item.scheduledMs,
        endMs: item.endMs ?? item.scheduledMs + 20 * 60_000,
        locationLabel,
        description: `${item.subtitle}${item.notes ? ` — ${item.notes}` : ''}`,
      })),
    );
    triggerTextDownload('tonights-observing-plan.ics', ics);
  };

  return (
    <section
      aria-labelledby="observing-session-heading"
      className={cn(
        'container-primary p-4 sm:p-5 space-y-3 font-mono',
        nightVision && 'border-red-900/70 bg-red-950/20 text-red-200',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle pb-2.5">
        <div>
          <h2 id="observing-session-heading" className="text-sm font-bold uppercase tracking-wider">
            My Tonight&apos;s Observing Plan ({completedCount}/{ordered.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Pin targets from the Sky Dome or Satellite Studio — ordered chronologically so nothing sets before you see it.
          </p>
        </div>

        {ordered.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border border-border hover:bg-muted/60 transition-colors"
            >
              {copied ? (
                <Check className={cn('w-3.5 h-3.5', nightVision ? 'text-red-300' : 'text-primary')} aria-hidden="true" />
              ) : (
                <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy Plan'}
            </button>
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border border-primary/50 bg-primary/10 hover:bg-primary/20 transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Export .ics
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {ordered.length === 0 ? (
        <p className="text-xs text-muted-foreground py-2">
          Your observing checklist is empty. Click any star, planet, deep-sky object, or satellite pass above and choose <strong>Add to Plan</strong>.
        </p>
      ) : (
        <ul className="divide-y divide-border/50">
          {ordered.map((item) => (
            <li key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={() => onToggleComplete(item.id)}
                  className="mt-0.5 accent-[var(--primary)]"
                />
                <span className={cn('min-w-0', item.completed && 'line-through opacity-60')}>
                  <span className="font-bold block truncate">{item.name}</span>
                  <span className="text-muted-foreground block truncate">
                    {item.subtitle} · {formatObservingTime(item.scheduledMs, timeZone)}
                  </span>
                </span>
              </label>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onJumpToTime(item.scheduledMs)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border hover:bg-muted/60"
                  title="Jump Sky Dome to this time"
                >
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  View
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label={`Remove ${item.name} from plan`}
                  className="p-1 text-muted-foreground hover:text-foreground"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
