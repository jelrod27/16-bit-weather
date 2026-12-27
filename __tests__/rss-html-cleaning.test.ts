/**
 * Tests for RSS HTML entity cleaning - CodeQL fix for double escaping
 */
import { decodeHtmlEntities } from '@/lib/services/rss/html-utils';

describe('RSS HTML cleaning - double escaping prevention', () => {
  it('should NOT double-decode &amp;lt; into <', () => {
    expect(decodeHtmlEntities('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
  });

  it('should decode basic HTML entities', () => {
    expect(decodeHtmlEntities('Hello &amp; World')).toBe('Hello & World');
  });

  it('should safely handle encoded tags without creating injectable HTML', () => {
    // &lt;script&gt; must NOT produce angle brackets — entities are stripped, not decoded
    const result = decodeHtmlEntities('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result).toBe('scriptalert(1)/script');
  });

  it('should handle nested/overlapping tag patterns like <<script>script>', () => {
    const result = decodeHtmlEntities('<<script>script>alert(1)');
    expect(result).toBe('scriptalert(1)');
  });
});
