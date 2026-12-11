/**
 * 16-Bit Weather Platform - News Hero Component
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 */

'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, Clock, MapPin, Activity, ArrowRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { themeTokens } from '@/lib/theme-tokens';
import { isVerifiedActiveWarning } from '@/lib/news/rails';
import CategoryBadge from './CategoryBadge';
import PriorityIndicator from './PriorityIndicator';
import NewsVisual, { NewsHazardFacts } from './NewsVisual';
import type { RSSItem } from '@/lib/services/rss/rssAggregator';
import { resolveNewsCardTarget } from '@/lib/news/card-target';

interface NewsHeroProps {
  item: RSSItem;
  className?: string;
}

const OVERLAY_LINK_CLASS =
  'absolute inset-0 z-0 rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

export default function NewsHero({ item, className }: NewsHeroProps): React.ReactElement {
  const themeClasses = themeTokens.weather;
  const target = resolveNewsCardTarget(item);
  const activeWarning = isVerifiedActiveWarning(item);

  // Calculate time ago
  const timeAgo = getTimeAgo(new Date(item.timestamp));
  const ariaLabel = `${item.title} from ${item.source}, ${timeAgo}. ${
    target?.external === false ? 'View in Warning Center' : 'Opens in new tab'
  }`;

  return (
    <Card
      className={cn(
        'relative overflow-hidden group transition-all hover:shadow-xl container-primary card-interactive',
        activeWarning && 'ring-2 ring-destructive',
        themeClasses.background,
        className
      )}
    >
      {target && (
        target.external ? (
          <a
            href={target.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ariaLabel}
            className={OVERLAY_LINK_CLASS}
          />
        ) : (
          <Link href={target.href} aria-label={ariaLabel} className={OVERLAY_LINK_CLASS} />
        )
      )}

      <div className="flex flex-col lg:flex-row">
        <NewsVisual item={item} variant="hero" className="w-full lg:w-1/2 shrink-0" />

        {/* Content */}
        <CardContent className="flex-1 p-6 lg:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              <CategoryBadge category={item.category} />
              {activeWarning && <PriorityIndicator priority={item.priority} showLabel size="md" />}
              {item.magnitude && (
                <span className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold rounded font-mono',
                  item.magnitude >= 6 ? 'bg-red-600 text-white' :
                  item.magnitude >= 5 ? 'bg-orange-500 text-white' :
                  'bg-yellow-500 text-black'
                )}>
                  <Activity className="w-3 h-3" />
                  M{item.magnitude.toFixed(1)}
                </span>
              )}
            </div>
            <h2
              className={cn(
                'text-xl sm:text-2xl lg:text-3xl font-bold font-mono mb-4 group-hover:underline',
                themeClasses.headerText
              )}
            >
              {item.title}
            </h2>
            <NewsHazardFacts item={item} />
            {item.description && (
              <p className={cn('text-sm sm:text-base lg:text-lg mb-4', themeClasses.text)}>
                {item.description}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-4 pt-4 border-t-2 border-dashed">
            <div className="flex flex-col gap-1">
              <div className={cn('text-sm flex items-center gap-2', themeClasses.text)}>
                <Clock className="w-4 h-4" />
                <span>{timeAgo}</span>
                <span>•</span>
                <span>{item.source}</span>
              </div>
              {item.location && (
                <div className={cn('text-sm flex items-center gap-2', themeClasses.text)}>
                  <MapPin className="w-4 h-4" />
                  <span>{item.location}</span>
                </div>
              )}
            </div>
            {target && (
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center rounded-md border-2 border-input bg-background px-4 py-2 font-mono font-bold text-sm text-primary flex-shrink-0 group-hover:bg-accent group-hover:text-accent-foreground transition-colors"
              >
                {target.external ? 'READ FULL STORY' : 'VIEW WARNING'}{' '}
                {target.external ? (
                  <ExternalLink className="w-4 h-4 ml-2" aria-hidden="true" />
                ) : (
                  <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
                )}
              </span>
            )}
          </div>
        </CardContent>
      </div>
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
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
