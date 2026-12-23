import { Suspense } from 'react';
import Link from 'next/link';
import StargazerContextLink from './StargazerContextLink';
import type { ReactElement } from 'react';
import type { RelatedObject } from '@/lib/stargazer/object-guides';

interface ObjectGuideLinksProps {
  id: string;
  related: RelatedObject[];
}

export default function ObjectGuideLinks({ id, related }: ObjectGuideLinksProps): ReactElement {
  return (
    <nav aria-label="Related observing guides" className="container-primary space-y-3 p-4 text-sm">
      <h2 className="font-semibold">Compare sky positions with {id}</h2>
      <p className="text-xs text-muted-foreground">
        The angle shows how far apart the targets appear in the sky. Check each guide for local visibility.
      </p>
      <ul className="space-y-2">
        {related.map(target => (
          <li key={target.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <Suspense fallback={<Link href={`/stargazer/objects/${target.id}`} prefetch={false}>{target.id} {target.name}</Link>}>
              <StargazerContextLink objectId={target.id} className="text-primary underline">
                {target.id} {target.name}
              </StargazerContextLink>
            </Suspense>
            <span className="text-xs text-muted-foreground">
              {target.constellation} · {target.separation < 0.1 ? '<0.1' : target.separation.toFixed(1)}° from {id}
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
