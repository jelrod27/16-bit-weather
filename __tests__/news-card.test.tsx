/**
 * Unit tests for NewsCard (default & compact variants) native links and routing.
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

import NewsCard from '@/components/news/NewsCard';
import type { RSSItem } from '@/lib/services/rss/rssAggregator';

function makeItem(overrides: Partial<RSSItem> = {}): RSSItem {
  return {
    id: 'src-1-1',
    title: 'Severe thunderstorm warning issued for the metro area',
    description: 'A line of storms is moving east.',
    url: 'https://example.com/article',
    source: 'Example News',
    sourceId: 'src',
    category: 'severe',
    priority: 'medium',
    timestamp: new Date(),
    imageUrl: 'https://cdn.example.com/a.jpg',
    image: overrides.imageUrl === undefined && 'imageUrl' in overrides ? undefined : {
      url: 'https://cdn.example.com/a.jpg', kind: 'editorial',
      alt: 'Severe thunderstorm warning article image', credit: 'Example News',
      sourceUrl: 'https://example.com/article', caption: 'Publisher-supplied image',
    },
    ...overrides,
  } as RSSItem;
}

describe('NewsCard default & compact variants', () => {
  it('renders a native external link on the headline without nested buttons', () => {
    render(<NewsCard item={makeItem()} />);

    const link = screen.getByRole('link', { name: /opens in new tab/i });
    expect(link).toHaveAttribute('href', 'https://example.com/article');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('button', { name: /read full article/i })).toBeNull();
  });

  it('renders a native external link in the compact variant', () => {
    render(<NewsCard item={makeItem()} variant="compact" />);

    const link = screen.getByRole('link', { name: /opens in new tab/i });
    expect(link).toHaveAttribute('href', 'https://example.com/article');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('routes verified NWS CAP items internally to /warnings/<id> instead of api.weather.gov', () => {
    render(
      <NewsCard
        item={makeItem({
          source: 'NWS',
          sourceId: 'nws-alerts',
          url: 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.123',
          hazard: {
            event: 'Tornado Warning',
            messageId: 'urn:oid:2.49.0.1.840.0.123',
          },
          identity: {
            authority: 'nws',
            eventId: 'nws:KFWD:TO:W:0001',
            productId: 'urn:oid:2.49.0.1.840.0.123',
          },
          imageUrl: undefined,
        })}
      />,
    );

    const link = screen.getByRole('link', { name: /View in Warning Center/i });
    expect(link).toHaveAttribute('href', '/warnings/urn%3Aoid%3A2.49.0.1.840.0.123');
    expect(link).not.toHaveAttribute('target', '_blank');
  });

  it('drops unsafe URLs without rendering a broken link', () => {
    render(<NewsCard item={makeItem({ url: 'javascript:alert(1)', imageUrl: undefined })} />);

    expect(screen.queryByRole('link')).toBeNull();
  });

  it('falls back to the placeholder when the image fails to load', () => {
    render(<NewsCard item={makeItem()} />);

    const img = screen.getByAltText(/severe thunderstorm warning/i);
    fireEvent.error(img);

    expect(screen.queryByAltText(/severe thunderstorm warning/i)).toBeNull();
    expect(screen.getAllByRole('link').length).toBeGreaterThan(0);
  });

  it('renders a placeholder (no <img>) for an imageless item with a native link', () => {
    render(<NewsCard item={makeItem({ imageUrl: undefined, category: 'earthquakes' })} />);

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.com/article');
  });

  it('shows a data-forward magnitude banner for imageless earthquakes', () => {
    render(
      <NewsCard
        item={makeItem({
          imageUrl: undefined,
          category: 'earthquakes',
          title: 'M 5.1 - south of Tonga',
          magnitude: 5.1,
          depth: 10,
          location: 'south of Tonga',
        })}
      />,
    );

    const banner = screen.getByTestId('news-card-data-banner');
    expect(banner).toHaveTextContent('M5.1');
    expect(banner).toHaveTextContent('south of Tonga');
    expect(banner).toHaveTextContent('10.0 km depth');
    expect(banner).not.toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('keeps decorative category banners hidden from assistive tech', () => {
    render(<NewsCard item={makeItem({ imageUrl: undefined, category: 'science' })} />);

    expect(screen.getByTestId('news-card-data-banner')).toHaveAttribute('aria-hidden', 'true');
  });
});
