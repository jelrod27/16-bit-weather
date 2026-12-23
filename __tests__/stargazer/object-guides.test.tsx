import { render, screen } from '@testing-library/react';
import ObjectGuideLinks from '@/components/stargazer/ObjectGuideLinks';
import StargazerContextLink from '@/components/stargazer/StargazerContextLink';
import catalog from '@/data/deep-sky-catalog.json';
import { MAX_DESCRIPTION_LENGTH } from '@/lib/seo/clamp-description';
import { buildRelatedObjects, objectDescription } from '@/lib/stargazer/object-guides';
import type { DeepSkyObject } from '@/lib/stargazer/types';

jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const objects = catalog as DeepSkyObject[];
const related = buildRelatedObjects(objects);

it('keeps every description unique, complete and within the snippet budget', () => {
  const descriptions = objects.map(objectDescription);
  expect(new Set(descriptions).size).toBe(objects.length);
  for (const description of descriptions) {
    expect(description).toMatch(/[.!?]$/);
    expect(description.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH);
  }
  const andromeda = objectDescription(objects.find(obj => obj.id === 'M31')!);
  expect(andromeda).toContain('Andromeda Galaxy');
  expect(andromeda).toContain('Sep–Dec');
  expect(andromeda).toContain('magnitude 3.4');
  const m86 = objects.find(obj => obj.id === 'M86')!;
  expect(m86.longDescription?.startsWith(objectDescription(m86))).toBe(true);
});

it('connects every guide to distinct reciprocal targets in sky-distance order', () => {
  for (const { id } of objects) {
    const neighbors = related.get(id)!;
    expect(neighbors.length).toBeGreaterThanOrEqual(2);
    expect(new Set(neighbors.map(entry => entry.id)).size).toBe(neighbors.length);
    neighbors.forEach((entry, i) => {
      expect(entry.id).not.toBe(id);
      expect(entry.separation).toBeGreaterThanOrEqual(neighbors[i - 1]?.separation ?? 0);
      expect(related.get(entry.id)?.some(other => other.id === id)).toBe(true);
    });
  }
  expect(related.get('M31')?.slice(0, 2).map(entry => entry.id)).toEqual(['M32', 'M110']);
  expect(related.get('M31')?.[0].separation).toBeCloseTo(0.4, 1);
});

it.each(['', '?equipment=binoculars&from=sky'])('links to the catalog and neighbors with the current plan %s', query => {
  window.history.replaceState(null, '', '/stargazer/objects/M31' + query);
  render(<>
    <StargazerContextLink catalog>Catalog</StargazerContextLink>
    <ObjectGuideLinks id="M31" related={related.get('M31')!} />
  </>);
  expect(screen.getByRole('link', { name: 'Catalog' })).toHaveAttribute('href', '/stargazer/objects' + query);
  expect(screen.getByRole('link', { name: /^M32 / })).toHaveAttribute('href', '/stargazer/objects/M32' + query);
});
