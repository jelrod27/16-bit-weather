'use client';

import { useEffect, useState } from 'react';
import { operatorName } from '@/lib/aviation/airlines';
import { MAX_AIRCRAFT_RADIUS_NM, type Aircraft } from '@/lib/aviation/aircraft-types';

type PhotoInfo = {
  thumbnail: { src: string };
  thumbnail_large?: { src: string };
  link: string;
  photographer: string;
};

interface AircraftPhotoProps {
  aircraft: Aircraft;
  areaFlights: Aircraft[];
}

function fleetMatches(selected: Aircraft, flights: Aircraft[]): string[] {
  const operator = operatorName(selected.callsign);
  const ids = new Set<string>();
  for (const other of flights) {
    if (other.typeCode !== selected.typeCode || operatorName(other.callsign) !== operator
      || other.icao24 === selected.icao24 || !/^[a-f0-9]{6}$/i.test(other.icao24)
      || (selected.registration && other.registration === selected.registration)) continue;
    ids.add(other.icao24);
    if (ids.size === 2) break;
  }
  return [...ids];
}

export default function AircraftPhoto({ aircraft, areaFlights }: AircraftPhotoProps) {
  // The map recenters and temporarily clears its area feed on selection.
  const [selected] = useState(aircraft);
  const operator = operatorName(selected.callsign);
  const [matches, setMatches] = useState(() => fleetMatches(selected, areaFlights));
  const [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState<PhotoInfo | null>(null);
  const canMatch = operator && selected.typeCode && !['ZZZZ', 'UNKN'].includes(selected.typeCode);
  const hex = attempt === 0 ? selected.icao24 : canMatch ? matches[attempt - 1] : undefined;

  // If no local match was available, try one wider public traffic snapshot.
  // Never request a photo for another type or an unidentified operator.
  const expand = !!canMatch && attempt === 1 && matches.length === 0;
  useEffect(() => {
    if (!expand) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      lat: String(selected.lat), lon: String(selected.lon), radius: String(MAX_AIRCRAFT_RADIUS_NM),
    });
    void fetch(`/api/aviation/aircraft?${params}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const { aircraft: nearby } = await response.json();
        if (!controller.signal.aborted && Array.isArray(nearby)) setMatches(fleetMatches(selected, nearby));
      })
      .catch(() => { /* No fleet example available. */ });
    return () => controller.abort();
  }, [expand, selected]);

  useEffect(() => {
    if (!hex) return;
    const controller = new AbortController();
    // Give Strict Mode's mount cleanup a chance to cancel before sending.
    void Promise.resolve()
      .then(() => controller.signal.aborted ? null
        : fetch(`/api/aviation/aircraft/photo?hex=${encodeURIComponent(hex)}`, { signal: controller.signal }))
      .then(async response => {
        // Don't multiply requests on service failures or throttling.
        if (!response?.ok) return;
        const data: { photos?: PhotoInfo[] } = await response.json();
        if (controller.signal.aborted) return;
        const item = data.photos?.[0];
        if (item?.photographer && item.link && item.thumbnail?.src) setPhoto(item);
        else setAttempt(previous => previous + 1);
      })
      .catch(() => { /* A photo is optional. Leave flight details available. */ });
    return () => controller.abort();
  }, [hex]);

  // Type metadata can disappear or change between polls. Keep the original
  // request budget for the selection, but never mislabel a fleet example.
  const example = attempt > 0;
  if (!photo || (example && selected.typeCode !== aircraft.typeCode)) return null;
  const ident = aircraft.registration || aircraft.callsign || aircraft.icao24.toUpperCase();
  return (
    <a
      href={photo.link}
      target="_blank"
      rel="noopener noreferrer"
      className="group block border-t border-border p-3 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
    >
      {example && (
        <span className="mb-2 block text-xs font-semibold">
          Fleet example · {operator} {aircraft.typeCode}
        </span>
      )}
      {/* Planespotters requires direct browser loads of its unmodified thumbnails. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.thumbnail_large?.src ?? photo.thumbnail.src}
        alt={example ? `Fleet example · ${operator} ${aircraft.typeCode}` : `Aircraft ${ident}`}
        className="aspect-[3/2] w-full rounded bg-muted object-contain"
        onError={() => {
          if (photo.thumbnail_large && photo.thumbnail_large.src !== photo.thumbnail.src) {
            setPhoto({ ...photo, thumbnail_large: undefined });
          } else {
            setAttempt(previous => previous + 1);
            setPhoto(null);
          }
        }}
      />
      <span className="mt-2 flex flex-wrap justify-between gap-x-2 text-xs">
        <span className="text-muted-foreground [overflow-wrap:anywhere]">© {photo.photographer}</span>
        <span className="text-primary underline underline-offset-2 group-hover:no-underline">Planespotters.net ↗</span>
      </span>
    </a>
  );
}
