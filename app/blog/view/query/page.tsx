import type { Metadata } from 'next'
import type { BlogIndexSearchParams } from '@/lib/blog/query'
import { renderBlogArchive, blogMetadata } from '../../blog-archive'

interface PageProps {
  searchParams: Promise<BlogIndexSearchParams>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  return blogMetadata(await searchParams)
}

export default async function BlogPage({ searchParams }: PageProps): Promise<React.JSX.Element> {
  return renderBlogArchive(await searchParams)
}
