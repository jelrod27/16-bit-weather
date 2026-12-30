'use client';

import { warningCoverageCopy, type AlertCoverage } from '@/lib/warnings/coverage-status';
import Link from 'next/link';
import { Bell, ChevronRight, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { happeningNowEmptyCopy } from '@/lib/home/hub-utils';
import { getHubAlertsHref } from '@/lib/home/hub-links';

export type HappeningNowCardProps = {
  coverage?: AlertCoverage;
  count: number | null;
  headline: string;
  severity: string | null;
  topAlertId: string | null;
  otherEvents?: string[];
  nearbyCount?: number;
  nearbyTopId?: string | null;
  accentColor: string;
  loading?: boolean;
};

export default function HappeningNowCard({
  coverage = 'supported',
  count,
  headline,
  severity,
  topAlertId,
  otherEvents = [],
  nearbyCount = 0,
  nearbyTopId = null,
  accentColor,
  loading = false,
}: HappeningNowCardProps) {
  const pending = loading || coverage === 'loading';
  const supported = !pending && coverage === 'supported' && count != null;
  const covering = supported && count > 0;
  const emptyCopy = happeningNowEmptyCopy(nearbyCount);
  const href = getHubAlertsHref(supported ? (covering ? topAlertId : nearbyTopId) : null);

  const primary = (
    <Link
      prefetch={false}
      href={href}
      data-testid="local-warning"
      data-warning-state={covering ? 'active' : !supported ? 'unknown' : nearbyCount ? 'nearby' : 'quiet'}
      className={cn(
        'mt-3 flex min-h-11 items-center justify-between gap-2 border-l-[3px] px-3 text-sm hover:bg-muted',
        covering ? 'rounded-r-md bg-card py-2' : 'border-muted-foreground',
      )}
      style={covering ? { borderColor: accentColor } : undefined}
    >
      {covering
        ? <TriangleAlert className="shrink-0" size={18} aria-hidden="true" />
        : <Bell className="shrink-0" size={16} aria-hidden="true" />}
      <div aria-live="polite" className="flex-1">
        {!supported ? (
          <p>{warningCoverageCopy(pending ? 'loading' : coverage === 'supported' ? 'unavailable' : coverage)}</p>
        ) : (
          <>
            <p className="font-semibold">
              {covering ? headline : emptyCopy.headline}
              {covering && severity && <span className="text-xs font-normal"> · {severity}</span>}
            </p>
            <p className="text-xs text-muted-foreground">
              {covering ? `${count} active alert${count === 1 ? '' : 's'} for this pin` : emptyCopy.detail}
            </p>
            {covering && otherEvents.length > 0 && (
              <p className="text-xs">
                {otherEvents.slice(0, 3).join(' · ')}{otherEvents.length > 3 ? ' …' : ''}
              </p>
            )}
          </>
        )}
      </div>
      <ChevronRight aria-hidden="true" className="shrink-0 text-primary" size={18} />
    </Link>
  );

  if (!covering || count < 2) return primary;
  return (
    <div>
      {primary}
      <Link href="/warnings" prefetch={false} className="inline-flex min-h-11 items-center px-3 text-sm underline">
        View all alerts
      </Link>
    </div>
  );
}
