interface AirportClockProps {
  label: string;
  instant?: string | null;
  timeZone?: string | null;
  unavailable?: string;
}

// Format the event's instant, so each airport's DST rule applies even when
// the flight crosses a clock change. Never use the viewer's zone as a default.
function localTime(instant: string, timeZone: string) {
  const date = new Date(instant);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    return {
      date: date.toLocaleDateString('en-US', { timeZone, month: 'short', day: 'numeric' }),
      clock: date.toLocaleTimeString('en-US', {
        timeZone, hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
      }),
      timeZone,
    };
  } catch {
    // Older browsers may not recognize a newly introduced IANA zone.
    return null;
  }
}

export default function AirportClock({ label, instant, timeZone, unavailable = 'Unavailable' }: AirportClockProps) {
  const local = instant && ((timeZone && localTime(instant, timeZone)) || localTime(instant, 'UTC'));
  return (
    <div>
      <dt className="text-xs text-muted-foreground">
        <span>{label}</span>{local && <span className="whitespace-nowrap"> · {local.date}</span>}
      </dt>
      <dd className="text-base font-semibold tabular-nums">
        {local && instant ? <time dateTime={instant} title={local.timeZone}>{local.clock}</time>
          : <span className="text-xs">{unavailable}</span>}
      </dd>
    </div>
  );
}
