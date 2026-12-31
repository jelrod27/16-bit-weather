interface AirportClockProps {
  label: string;
  instant?: string | null;
  timeZone?: string | null;
  unavailable?: string;
  scheduled?: string;
  compare?: boolean;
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

function difference(minutes: number): string {
  if (minutes === 0) return 'On time';
  const magnitude = Math.abs(minutes);
  const duration = magnitude < 60 ? magnitude + ' min' : Math.floor(magnitude / 60) + 'h ' + magnitude % 60 + 'm';
  return duration + (minutes < 0 ? ' early' : ' late');
}

export default function AirportClock({
  label, instant, timeZone, unavailable = 'Unavailable', scheduled, compare = true,
}: AirportClockProps) {
  const local = instant && ((timeZone && localTime(instant, timeZone)) || localTime(instant, 'UTC'));
  const planned = scheduled && ((timeZone && localTime(scheduled, timeZone)) || localTime(scheduled, 'UTC'));
  // Compare the displayed minute of each instant, even across midnight or DST.
  const delta = compare && planned && local && scheduled && instant
    ? Math.floor(Date.parse(instant) / 60_000) - Math.floor(Date.parse(scheduled) / 60_000) : null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">
        <span>{label}</span>{local && <span className="whitespace-nowrap"> · {local.date}</span>}
      </dt>
      <dd className="text-base font-semibold tabular-nums">
        {local && instant ? <time dateTime={instant} title={local.timeZone}>{local.clock}</time>
          : <span className="text-xs">{unavailable}</span>}
      </dd>
      {planned && scheduled && (
        <dd className="text-xs tabular-nums">
          <span className="block text-muted-foreground">
            Scheduled{(!local || planned.date !== local.date) && <> · {planned.date}</>}
          </span>
          <time dateTime={scheduled} title={planned.timeZone} className="block">{planned.clock}</time>
          {delta !== null && (
            <span className={delta > 0
              ? 'font-semibold text-[color:light-dark(#92400e,#fcd34d)]'
              : 'font-semibold text-[color:light-dark(#065f46,#6ee7b7)]'}>
              {difference(delta)}
            </span>
          )}
        </dd>
      )}
    </div>
  );
}
