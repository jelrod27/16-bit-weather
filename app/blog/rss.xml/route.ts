import { getAllPosts } from '@/lib/blog'
import { buildBlogRssXml } from '@/lib/blog/rss'

export async function GET() {
  const rss = buildBlogRssXml(getAllPosts())

  return new Response(rss, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
    },
  })
}
