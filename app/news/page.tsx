import { Suspense, type ReactElement } from 'react';
import NewsPageClient, { type LatestNewsDispatch } from '@/components/news/NewsPageClient';
import NewsSeoContent from '@/components/news/news-seo-content';
import { getAllPosts } from '@/lib/blog';
import { formatBlogDate } from '@/lib/blog/date';
import { parseNewsSearchParams } from '@/lib/news/query';
import { decodeHtmlEntities } from '@/lib/services/rss/html-utils';

interface NewsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NewsPage({ searchParams }: NewsPageProps): Promise<ReactElement> {
  const initialView = parseNewsSearchParams(await searchParams);
  const newestPost = getAllPosts()[0];
  const latestDispatch: LatestNewsDispatch | null = newestPost
    ? {
        slug: newestPost.slug,
        title: decodeHtmlEntities(newestPost.title),
        summary: decodeHtmlEntities(newestPost.summary),
        dateLabel: formatBlogDate(newestPost.date, 'short'),
        readTime: newestPost.readTime,
        cadenceLabel:
          newestPost.cadence === 'wednesday_topic'
            ? 'Wednesday Deep-Dive'
            : 'Sunday Weather Dispatch',
      }
    : null;

  return (
    <Suspense fallback={<NewsSeoContent />}>
      <NewsPageClient initialView={initialView} latestDispatch={latestDispatch}>
        <NewsSeoContent />
      </NewsPageClient>
    </Suspense>
  );
}
