/**
 * 16-Bit Weather Platform - News Card Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 */

'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, Clock, MapPin, Activity, ArrowRight } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { themeTokens } from '@/lib/theme-tokens';
import CategoryBadge from './CategoryBadge';
import PriorityIndicator from './PriorityIndicator';
import NewsVisual, { NewsHazardFacts } from './NewsVisual';
import type { RSSItem } from '@/lib/services/rss/rssAggregator';
import { resolveNewsCardTarget, type NewsCardTarget } from '@/lib/news/card-target';

interface NewsCardProps {
  item: RSSItem;
  variant?: 'default' | 'compact' | 'featured';
  className?: string;
}

const OVERLAY_LINK_CLASS =
  'absolute inset-0 z-0 rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

function CardOverlayLink({
  target,
  ariaLabel,
}: {
  target: NewsCardTarget | null;
  ariaLabel: string;
}) {
  if (!target) return null;
  if (!target.external) {
    return <Link href={target.href} aria-label={ariaLabel} className={OVERLAY_LINK_CLASS} />;
  }
  return (
    <a
      href={target.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      className={OVERLAY_LINK_CLASS}
    />
  );
}

export default function NewsCard({ item, variant = 'default', className }: NewsCardProps): React.ReactElement {
  const themeClasses = themeTokens.weather;
  const target = resolveNewsCardTarget(item);

  // Calculate time ago
  const timeAgo = getTimeAgo(new Date(item.timestamp));

  const ariaLabel = `${item.title} from ${item.source}, ${timeAgo}. ${
    target?.external === false ? 'View in Warning Center' : 'Opens in new tab'
  }`;

  // Truncate title and description
  const maxTitleLength = variant === 'compact' ? 60 : 80;
  const maxDescriptionLength = variant === 'compact' ? 100 : 150;

  const truncatedTitle =
    item.title.length > maxTitleLength
      ? item.title.substring(0, maxTitleLength).trim() + '...'
      : item.title;

  const truncatedDescription = item.description
    ? item.description.length > maxDescriptionLength
      ? item.description.substring(0, maxDescriptionLength).trim() + '...'
      : item.description
    : '';

  // Priority-based border styles. Low priority falls back to a visible theme
  // border (border-border) rather than themeClasses.borderColor, which is
  // border-transparent for the 'weather' variant and left low-priority cards
  // edgeless and blended into the page on every theme.
  const priorityBorderClass =
    item.priority === 'high'
      ? 'border-destructive hover:border-destructive/80'
      : item.priority === 'medium'
      ? 'border-yellow-500 hover:border-yellow-400'
      : 'border-border';

  // Compact variant
  if (variant === 'compact') {
    return (
      <Card
        className={cn(
          'relative border-2 transition-all hover:shadow-lg group card-interactive',
          priorityBorderClass,
          'bg-card',
          className
        )}
      >
        <CardOverlayLink target={target} ariaLabel={ariaLabel} />
        <CardContent className="p-4">
          <div className="flex gap-3">
            <NewsVisual item={item} variant="compact" />

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <PriorityIndicator priority={item.priority} size="sm" />
                <CategoryBadge category={item.category} />
                {/* Magnitude badge for earthquakes */}
                {item.magnitude && (
                  <span className={cn(
                    'inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold border-2 rounded font-mono',
                    item.magnitude >= 6 ? 'bg-red-600 text-white border-red-800' :
                    item.magnitude >= 5 ? 'bg-orange-500 text-white border-orange-700' :
                    'bg-yellow-500 text-black border-yellow-700'
                  )}>
                    <Activity className="w-3 h-3" />
                    M{item.magnitude.toFixed(1)}
                  </span>
                )}
              </div>
              <h3
                className={cn(
                  'text-sm font-bold font-mono line-clamp-2 group-hover:underline',
                  themeClasses.headerText
                )}
              >
                {truncatedTitle}
              </h3>
              <NewsHazardFacts item={item} />
              <p className={cn('text-xs mt-1', themeClasses.text)}>
                {item.source} • {timeAgo}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        'relative border-2 transition-all hover:shadow-lg overflow-hidden group flex flex-col h-full card-interactive',
        priorityBorderClass,
        'bg-card',
        className
      )}
    >
      <CardOverlayLink target={target} ariaLabel={ariaLabel} />
      <NewsVisual item={item} />

      {/* Header */}
      <CardHeader className="flex-1">
        <div className="flex gap-2 mb-2 flex-wrap">
          <CategoryBadge category={item.category} />
          <PriorityIndicator priority={item.priority} size="sm" />
          {/* Magnitude badge for earthquakes */}
          {item.magnitude && (
            <span className={cn(
              'inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold border-2 rounded font-mono',
              item.magnitude >= 6 ? 'bg-red-600 text-white border-red-800' :
              item.magnitude >= 5 ? 'bg-orange-500 text-white border-orange-700' :
              'bg-yellow-500 text-black border-yellow-700'
            )}>
              <Activity className="w-3 h-3" />
              M{item.magnitude.toFixed(1)}
            </span>
          )}
        </div>
        <CardTitle
          className={cn(
            'text-base sm:text-lg font-bold font-mono line-clamp-3 group-hover:underline',
            themeClasses.headerText
          )}
        >
          {truncatedTitle}
        </CardTitle>
        <NewsHazardFacts item={item} />
      </CardHeader>

      {/* Description */}
      {truncatedDescription && (
        <CardContent className="pt-0">
          <p className={cn('text-sm line-clamp-3', themeClasses.text)}>{truncatedDescription}</p>
        </CardContent>
      )}

      {/* Footer */}
      <CardFooter className="flex justify-between items-center border-t-2 pt-4 gap-2">
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <div className={cn('text-xs flex items-center gap-1', themeClasses.text)}>
            <Clock className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{timeAgo}</span>
          </div>
          {item.location && (
            <div className={cn('text-xs flex items-center gap-1', themeClasses.text)}>
              <MapPin className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{item.location}</span>
            </div>
          )}
          <div className={cn('text-xs truncate', themeClasses.text)}>
            {item.source}
          </div>
        </div>
        {target && (
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center rounded-md border-2 border-input bg-background px-3 py-1.5 font-mono font-bold text-xs text-primary flex-shrink-0 group-hover:bg-accent group-hover:text-accent-foreground transition-colors"
          >
            {target.actionLabel}{' '}
            {target.external ? (
              <ExternalLink className="w-3 h-3 ml-1" aria-hidden="true" />
            ) : (
              <ArrowRight className="w-3 h-3 ml-1" aria-hidden="true" />
            )}
          </span>
        )}
      </CardFooter>
    </Card>
  );
}

/**
 * Calculate time ago string
 */
function getTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  // Format as date if older than 7 days
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
