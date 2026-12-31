import { GUIDE_REVISIONS, startOfUtcHour } from '@/lib/seo/sitemap-lastmod'

describe('sitemap modification dates', () => {
  it.each(Object.entries(GUIDE_REVISIONS))('uses a valid calendar date for %s', (_, date) => {
    expect(new Date(date).toISOString().slice(0, 10)).toBe(date)
  })

  const now = new Date('2026-08-27T21:17:44.123Z')

  it('floors live-hub timestamps to the UTC hour', () => {
    expect(startOfUtcHour(now).toISOString()).toBe('2026-08-27T21:00:00.000Z')
  })
})
