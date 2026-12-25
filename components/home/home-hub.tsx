'use client';

import Link from 'next/link';
import { cn } from '@/lib/utils';
import { CloudLightning, Newspaper, Telescope } from 'lucide-react';
import { getCategoryConfig } from '@/components/news/CategoryBadge';
import HomeHubCard, { HUB_CARD_MIN_HEIGHT } from '@/components/home/home-hub-card';
import { stargazerCardDetail } from '@/lib/home/hub-location';
import {
  shouldShowHubHeadline,
  shouldShowSpcOutlook,
  shouldShowStargazerCard,
} from '@/lib/home/hub-utils';
import type { HubUserLocation } from '@/lib/home/hub-utils';
import {
  getHeadlineCardValue,
  getStargazerCardValue,
  type HomeHubData,
} from '@/hooks/use-home-hub-data';
import { getHubHeadlineHref, getHubStargazerHref } from '@/lib/home/hub-links';

export interface HomeHubProps {
  userLocation: HubUserLocation;
  data: HomeHubData;
  className?: string;
}

function stargazerAccent(score: number | null): string {
  if (score == null) return '#64748b';
  if (score >= 80) return '#34d399';
  if (score >= 60) return '#4ade80';
  if (score >= 40) return '#facc15';
  if (score >= 20) return '#fb923c';
  return '#f87171';
}

export default function HomeHub({ userLocation, className, data }: HomeHubProps): React.JSX.Element | null {
  const showSpc = shouldShowSpcOutlook(data.spc.riskCode, data.spc.loading, data.spc.inRegion);
  const showHeadline = shouldShowHubHeadline(data.headline);
  const showStargazer = shouldShowStargazerCard(data.stargazer);
  const hasVisibleCard = showSpc || showHeadline || showStargazer;

  if (!data.loading && !hasVisibleCard) {
    return null;
  }

  const skyDetail = stargazerCardDetail(data.stargazer);
  const headlineCategory = data.headline.category
    ? getCategoryConfig(data.headline.category)
    : null;

  return (
    <section
      data-testid="home-hub"
      aria-label="Local weather and global updates"
      className={cn('min-w-0', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="forecast-title">Local weather &amp; global updates</h2>
        <div className="flex flex-auto items-center justify-between gap-3 sm:flex-initial">
          {data.headline.lastUpdatedLabel && <p className="text-xs text-muted-foreground">{data.headline.lastUpdatedLabel}</p>}
          <Link href="/news" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">
            News wire →
          </Link>
        </div>
      </div>
      <div className="forecast-surface update-list">
        {data.loading && !hasVisibleCard && [0, 1].map(key => (
          <div key={key} aria-hidden className={cn('bg-muted motion-safe:animate-pulse', HUB_CARD_MIN_HEIGHT)} />
        ))}
        {showSpc ? (
          <HomeHubCard
            icon={<CloudLightning size={22} />}
            title="Storms near you"
            value={`${data.spc.label ?? 'Elevated'} risk today`}
            detail="Severe weather outlook"
            href="/severe"
            accentColor={data.spc.fill}
          />
        ) : null}

        {showHeadline ? (
          <HomeHubCard
            icon={<Newspaper size={22} />}
            title={headlineCategory ? headlineCategory.label : 'Breaking'}
            value={getHeadlineCardValue(data.headline)}
            detail="Global news"
            href={getHubHeadlineHref(data.headline)}
            accentColor="hsl(var(--primary))"
          />
        ) : null}

        {showStargazer ? (
          <HomeHubCard
            icon={<Telescope size={22} />}
            title="Tonight's sky"
            value={getStargazerCardValue(data.stargazer)}
            detail={skyDetail === data.stargazer.label ? undefined : skyDetail}
            href={getHubStargazerHref(userLocation)}
            accentColor={stargazerAccent(data.stargazer.score)}
            loading={data.stargazer.loading}
          />
        ) : null}
      </div>
    </section>
  );
}
