import { ChevronRight, Radar } from 'lucide-react';
import type { Aircraft } from '@/lib/aviation/aircraft-types';
import { AIRCRAFT_MARKERS, aircraftMarker } from '@/lib/aviation/airplane-icon';
import { operatorName } from '@/lib/aviation/airlines';

type Props = {
  aircraft: Aircraft[];
  onSelect: (aircraft: Aircraft) => void;
  loading: boolean;
};

export default function AreaFlights({ aircraft, onSelect, loading }: Props) {
  return (
    <section aria-label="Area flights" className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <h2 className="flex items-center gap-2 bg-[#0c203e] px-4 py-3 font-bold text-white">
        <Radar aria-hidden className="size-5 text-sky-300" /> Flights in this area
      </h2>
      {aircraft.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">
          {loading ? 'Looking for flights…' : 'Select a plane on the map or search by callsign to see its flight details.'}
        </p>
      )}
      <ul className="divide-y divide-border">
        {aircraft.map(plane => (
          <li key={plane.icao24}>
            <button type="button" onClick={() => onSelect(plane)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
              <span aria-hidden className="size-8 shrink-0 bg-contain bg-center bg-no-repeat"
                style={{
                  backgroundImage: `url(${AIRCRAFT_MARKERS[aircraftMarker(plane.typeCode)]})`,
                  transform: `rotate(${plane.trackDeg ?? 0}deg)`,
                }} />
              <span className="flex min-w-0 flex-1 flex-col">
                <strong>{plane.callsign || plane.registration || plane.icao24.toUpperCase()}</strong>
                <span className="truncate text-xs text-muted-foreground">{operatorName(plane.callsign) ?? plane.typeCode ?? 'Operator unknown'}</span>
              </span>
              <span className="font-mono text-sm tabular-nums">
                {plane.onGround ? 'Ground' : plane.altitudeFt != null ? `${plane.altitudeFt.toLocaleString()} ft` : '—'}
              </span>
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
