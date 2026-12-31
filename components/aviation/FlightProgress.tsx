'use client';

import { useEffect, useState } from 'react';
import AirportClock from './AirportClock';
import type { AirlineSchedule } from '@/lib/services/airline-schedule';
import type { FlightTimeZones } from '@/lib/aviation/airport-time-zones';

interface FlightProgressProps extends FlightTimeZones {
  schedule?: AirlineSchedule;
  departed: string;
  estimatedArrival?: string | null;
}

function duration(minutes: number): string {
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export default function FlightProgress({
  departed, estimatedArrival, departureTimeZone, arrivalTimeZone, schedule,
}: FlightProgressProps) {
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
  // The viewer's clock can be skewed or the page may have stayed open
  // overnight. Keep the filing visible even when progress is unreliable.
  const showProgress = elapsed >= 0 && elapsed <= 86_400_000;
  const hasEta = end > now;
  const progress = showProgress && hasEta ? Math.min(99, Math.floor(100 * elapsed / (end - start))) : null;

  return (
    <div className="mt-3 border-t border-border pt-2 text-xs tabular-nums" role="group" aria-label="Flight progress">
      <dl className="grid grid-cols-2 gap-x-2 [&>:last-child]:text-right">
        <AirportClock label="Departed" instant={departed} scheduled={schedule?.departure} timeZone={departureTimeZone} />
        <AirportClock label="Est. arrival" instant={hasEta ? estimatedArrival : null} timeZone={arrivalTimeZone}
          scheduled={schedule?.arrival} unavailable={end > start ? 'ETA passed' : 'Unavailable'} />
      </dl>
      {progress !== null && (
        <div role="progressbar" aria-label="Estimated flight time completed" aria-valuenow={progress}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: progress + '%' }} />
        </div>
      )}
      {showProgress && (
        <dl className="mt-2 flex flex-wrap justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <dt className="text-muted-foreground">In air</dt>
            <dd className="font-semibold">{duration(Math.floor(elapsed / 60_000))}</dd>
          </div>
          {hasEta && <div className="flex items-baseline gap-1">
            <dt className="text-muted-foreground">Est. left</dt>
            <dd className="font-semibold">{duration(Math.ceil((end - now) / 60_000))}</dd>
          </div>}
        </dl>
      )}
    </div>
  );
}
