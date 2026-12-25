'use client';

import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isExternalHubHref } from '@/lib/home/hub-links';

// Keep loading and loaded entries aligned.
export const HUB_CARD_MIN_HEIGHT = 'min-h-14 sm:min-h-20';

export interface HomeHubCardProps {
  title: string;
  icon: React.ReactNode;
  value: string;
  detail?: string;
  href: string;
  accentColor?: string;
  loading?: boolean;
  className?: string;
}

export default function HomeHubCard({
  title,
  icon,
  value,
  detail,
  href,
  accentColor = 'hsl(var(--primary))',
  loading = false,
  className,
}: HomeHubCardProps) {
  const external = isExternalHubHref(href);
  const classNames = cn(
    'update-row group grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 sm:px-4 sm:py-3',
    'hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2',
    HUB_CARD_MIN_HEIGHT,
    className,
  );

  const content = (
    <>
      <span className="text-primary" aria-hidden>{icon}</span>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-muted-foreground">
          <span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: accentColor }} aria-hidden />
          <span>{title}</span>
          {detail && <span className="update-detail">{detail}</span>}
        </div>
        {loading ? <div className="mt-1 h-4 w-3/4 bg-muted motion-safe:animate-pulse" aria-hidden /> : (
          <p className="mt-0.5 text-sm font-semibold text-foreground group-hover:text-primary sm:text-base">{value}</p>
        )}
      </div>
      {external ? <ArrowUpRight size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
    </>
  );

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="home-hub-card"
        className={classNames}
      >
        {content}
      </a>
    );
  }

  return (
    <Link href={href} data-testid="home-hub-card" className={classNames}>
      {content}
    </Link>
  );
}
