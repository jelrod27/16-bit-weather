import { metadata } from '@/app/layout'

describe('Root layout OG metadata', () => {
  it('should not reference non-existent og-image.png in twitter images', () => {
    const twitterImages = metadata.twitter && 'images' in metadata.twitter
      ? metadata.twitter.images
      : []
    const imageStr = JSON.stringify(twitterImages)
    expect(imageStr).not.toContain('og-image.png')
    expect(imageStr).toContain('/api/og')
  })
})
