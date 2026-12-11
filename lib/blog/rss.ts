import type { BlogPost } from '@/lib/blog'
import { blogPostImageUrl } from '@/lib/blog/post-jsonld'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/]]>/g, ']]&gt;')
}

/** Escape `]]>` inside CDATA sections so titles/summaries cannot terminate CDATA early. */
export function escapeCdata(value: string): string {
  return value.replace(/]]>/g, ']]]]><![CDATA[>')
}

function enclosureMimeType(url: string): string {
  const clean = url.split('?')[0].toLowerCase()
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg'
  if (clean.endsWith('.gif')) return 'image/gif'
  if (clean.endsWith('.webp')) return 'image/webp'
  return 'image/png'
}

export function buildBlogRssXml(posts: BlogPost[], siteUrl = 'https://www.16bitweather.co'): string {
  const rssItems = posts.map(post => {
    const imageUrl = blogPostImageUrl(post)
    const imageMime = enclosureMimeType(imageUrl)
    return `
    <item>
      <title><![CDATA[${escapeCdata(post.title)}]]></title>
      <link>${siteUrl}/blog/${encodeURIComponent(post.slug)}</link>
      <guid isPermaLink="true">${siteUrl}/blog/${encodeURIComponent(post.slug)}</guid>
      <description><![CDATA[${escapeCdata(post.summary)}]]></description>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <author>${escapeXml(`16bitbot@16bitweather.co (${post.author})`)}</author>
      <enclosure url="${escapeXml(imageUrl)}" type="${imageMime}" length="0" />
      ${post.tags.map(tag => `<category>${escapeXml(tag)}</category>`).join('\n      ')}
    </item>`
  }).join('')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>16 Bit Weather Blog</title>
    <link>${siteUrl}/blog</link>
    <description>Twice-weekly weather intelligence from 16bitbot: Sunday severe-weather rearviews and Wednesday meteorology deep-dives.</description>
    <language>en-us</language>
    <lastBuildDate>${posts.length > 0 ? new Date(posts[0].date).toUTCString() : new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${siteUrl}/blog/rss.xml" rel="self" type="application/rss+xml" />
    ${rssItems}
  </channel>
</rss>`.trim()
}
