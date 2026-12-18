import NewsView from '../../news-view'

interface NewsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function NewsPage({ searchParams }: NewsPageProps): Promise<React.JSX.Element> {
  return <NewsView searchParams={await searchParams} />
}
