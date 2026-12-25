import { clampDescription } from '@/lib/seo/clamp-description';
import { angularSeparationDeg } from './angular-separation';
import { formatBestMonths } from './catalog';
import type { DeepSkyObject } from './types';

/** Altitude at upper culmination above a level horizon, ignoring atmospheric refraction. */
export function transitAltitude(latitude: number, declination: number): number {
  return 90 - Math.abs(latitude - declination);
}

export interface RelatedObject {
  id: string;
  name: string;
  constellation: string;
  separation: number;
}

/** Link each target to the two closest catalog entries in the sky, in both directions. */
export function buildRelatedObjects(objects: DeepSkyObject[]): Map<string, RelatedObject[]> {
  const neighbors = new Map<string, RelatedObject[]>();
  function connect(from: DeepSkyObject, to: DeepSkyObject, separation: number): void {
    const links = neighbors.get(from.id) ?? [];
    if (links.some(link => link.id === to.id)) return;
    links.push({ id: to.id, name: to.name, constellation: to.constellation, separation });
    neighbors.set(from.id, links);
  }

  for (const target of objects) {
    const closest = objects.filter(other => other.id !== target.id).map(other => ({
      other,
      // The catalog stores right ascension in hours and declination in degrees.
      separation: angularSeparationDeg(target.dec, target.ra * 15, other.dec, other.ra * 15),
    })).sort((a, b) => a.separation - b.separation).slice(0, 2);
    for (const { other, separation } of closest) {
      connect(target, other, separation);
      connect(other, target, separation);
    }
  }
  for (const links of neighbors.values()) links.sort((a, b) => a.separation - b.separation);
  return neighbors;
}

/** Use complete observing facts instead of clipping a long scientific description. */
export function objectDescription(object: DeepSkyObject): string {
  const original = clampDescription(object.longDescription || object.description);
  if (/[.!?]$/.test(original)) return original;

  const months = formatBestMonths(object.bestMonths);
  const name = `${object.id} (${object.name})`;
  const magnitude = object.magnitude.toFixed(1);
  return `Find ${name} in ${object.constellation}. Check where to look from your city for this magnitude ${magnitude} target, best viewed ${months}.`;
}
