'use client';

import { useEffect, useState } from 'react';

interface FlightProgressProps {
  departed: string;
  estimatedArrival?: string | null;
}

function duration(minutes: number): string {
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export default function FlightProgress({ departed, estimatedArrival }: FlightProgressProps) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const start = Date.parse(departed);
  const end = Date.parse(estimatedArrival ?? '');
  const elapsed = now - start;
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > 86_400_000) return null;
  const hasEta = end > now;
  const progress = hasEta ? Math.min(99, Math.floor(100 * elapsed / (end - start))) : null;
  const arrival = hasEta ? new Date(end).toISOString() : null;
  const nextDay = arrival && arrival.slice(0, 10) !== new Date(now).toISOString().slice(0, 10);

  return (
    <div className="mt-3 border-t border-border pt-2 text-xs tabular-nums" role="group" aria-label="Flight progress">
      <dl className="flex flex-wrap justify-between gap-2">
        <div>
          <dt className="text-muted-foreground">In air</dt>
          <dd className="text-base font-semibold">{duration(Math.floor(elapsed / 60_000))}</dd>
        </div>
        {arrival && <div>
          <dt className="text-muted-foreground">Est. left</dt>
          <dd className="text-base font-semibold">{duration(Math.ceil((end - now) / 60_000))}</dd>
        </div>}
        <div className="text-right">
          <dt className="text-muted-foreground">Est. arrival</dt>
          <dd className="text-base font-semibold">
            {arrival ? <time dateTime={arrival}>
              {arrival.slice(11, 16)} <span className="text-xs">UTC{nextDay ? ' +1d' : ''}</span>
            </time> : <span className="text-xs">{end > start ? 'ETA passed' : 'Unavailable'}</span>}
          </dd>
        </div>
      </dl>
      {progress !== null && (
        <div role="progressbar" aria-label="Estimated flight time completed" aria-valuenow={progress}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: progress + '%' }} />
        </div>
      )}
    </div>
  );
}
