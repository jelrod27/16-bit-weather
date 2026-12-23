'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getStargazerHref, readStargazerContext } from '@/lib/stargazer/context';
import type { ReactNode } from 'react';

interface StargazerContextLinkProps {
  children: ReactNode;
  className?: string;
  catalog?: boolean;
  objectId?: string;
}

/** Small dynamic boundary so the guide's static content stays prerendered. */
export default function StargazerContextLink({ children, className, catalog, objectId }: StargazerContextLinkProps): ReactNode {
  const context = readStargazerContext(useSearchParams());
  const destination = objectId || catalog ? { objectId, catalog } : { tab: context.from };
  return <Link prefetch={false} className={className} href={getStargazerHref(context, destination)}>{children}</Link>;
}
