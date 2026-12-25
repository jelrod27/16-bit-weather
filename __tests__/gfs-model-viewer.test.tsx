import React, { Suspense } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({
    src,
    alt,
    className,
    width,
    height,
    onLoad,
    onError,
  }: {
    src: string;
    alt: string;
    className?: string;
    width?: number;
    height?: number;
    onLoad?: React.ReactEventHandler<HTMLImageElement>;
    onError?: React.ReactEventHandler<HTMLImageElement>;
    unoptimized?: boolean;
    priority?: boolean;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={className}
      width={width}
      height={height}
      onLoad={onLoad}
      onError={onError}
    />
  ),
}));

import GFSModelPage from '@/app/gfs-model/[region]/[run]/page';

async function renderViewer(region: string, run: string) {
  const params = Promise.resolve({ region, run });
  await act(async () => {
    render(
      <Suspense fallback={<div>Loading viewer...</div>}>
        <GFSModelPage params={params} />
      </Suspense>,
    );
  });
}

describe('GFSModelPage', () => {
  it('shows error state on image onError, increments retry param on Retry, and restores visible image on onLoad', async () => {
    await renderViewer('eus', '06z');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /back to news/i })).toHaveAttribute('href', '/news');

    const initialImg = screen.getByRole('img', {
      name: /GFS Model - East Coast \(06:00 UTC\)/i,
    });
    expect(initialImg).toHaveAttribute('src', '/api/gfs-image?run=06z&region=eus');
    expect(initialImg).toHaveClass('opacity-0');
    expect(screen.getByText('Loading GFS model...')).toBeInTheDocument();

    fireEvent.error(initialImg);

    expect(screen.getByText('Model Unavailable')).toBeInTheDocument();
    expect(
      screen.queryByRole('img', { name: /GFS Model - East Coast \(06:00 UTC\)/i }),
    ).not.toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: /retry/i });
    fireEvent.click(retryButton);

    expect(screen.queryByText('Model Unavailable')).not.toBeInTheDocument();
    const firstRetryImg = screen.getByRole('img', {
      name: /GFS Model - East Coast \(06:00 UTC\)/i,
    });
    expect(firstRetryImg).toHaveAttribute(
      'src',
      '/api/gfs-image?run=06z&region=eus&retry=1',
    );
    expect(firstRetryImg).toHaveClass('opacity-0');

    // A second failure + retry keeps incrementing the retry query parameter.
    fireEvent.error(firstRetryImg);
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    const secondRetryImg = screen.getByRole('img', {
      name: /GFS Model - East Coast \(06:00 UTC\)/i,
    });
    expect(secondRetryImg).toHaveAttribute(
      'src',
      '/api/gfs-image?run=06z&region=eus&retry=2',
    );

    fireEvent.load(secondRetryImg);

    expect(screen.queryByText('Loading GFS model...')).not.toBeInTheDocument();
    expect(screen.queryByText('Model Unavailable')).not.toBeInTheDocument();
    expect(secondRetryImg).toHaveClass('opacity-100');
    expect(secondRetryImg).not.toHaveClass('opacity-0');
  });

  it('preserves region on run switcher links and run on region switcher links', async () => {
    await renderViewer('tropatl', '18z');

    const runNav = screen.getByRole('navigation', { name: /GFS run cycle/i });
    for (const run of ['00z', '06z', '12z', '18z']) {
      const link = within(runNav).getByRole('link', { name: run.toUpperCase() });
      expect(link).toHaveAttribute('href', `/gfs-model/tropatl/${run}`);
      if (run === '18z') {
        expect(link).toHaveAttribute('aria-current', 'page');
      } else {
        expect(link).not.toHaveAttribute('aria-current');
      }
    }

    const regionNav = screen.getByRole('navigation', { name: /GFS region/i });
    const expectedRegions: Array<[string, string]> = [
      ['us', 'Americas / CONUS'],
      ['conus', 'Continental US'],
      ['eus', 'East Coast'],
      ['wus', 'West Coast'],
      ['tropatl', 'Tropical Atlantic'],
      ['epac', 'Eastern Pacific'],
    ];
    for (const [key, label] of expectedRegions) {
      const link = within(regionNav).getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', `/gfs-model/${key}/18z`);
      if (key === 'tropatl') {
        expect(link).toHaveAttribute('aria-current', 'page');
      } else {
        expect(link).not.toHaveAttribute('aria-current');
      }
    }
  });
});
