import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import PageWrapper from '@/components/page-wrapper';
import ObjectDetail from '@/components/stargazer/ObjectDetail';
import catalog from '@/data/deep-sky-catalog.json';
import { buildRelatedObjects, objectDescription } from '@/lib/stargazer/object-guides';
import { safeJsonLd } from '@/lib/utils';
import type { DeepSkyObject } from '@/lib/stargazer/types';

const related = buildRelatedObjects(catalog as DeepSkyObject[]);
const baseUrl = 'https://www.16bitweather.co/stargazer';

interface PageProps {
  params: Promise<{ id: string }>;
}

function getCatalogObject(id: string): DeepSkyObject | undefined {
  return (catalog as DeepSkyObject[]).find((obj) => obj.id.toLowerCase() === id.toLowerCase());
}

export function generateStaticParams() {
  return (catalog as DeepSkyObject[]).map((obj) => ({ id: obj.id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const obj = getCatalogObject(id);
  if (!obj) return { title: 'Object Not Found' };

  // The root layout's title template appends the brand.
  const title = `${obj.id} ${obj.name}: Observing Guide`;
  const description = objectDescription(obj);
  const ogImage = `/api/og?title=${encodeURIComponent(obj.id)}&subtitle=${encodeURIComponent(obj.name)}`;
  const pageUrl = `${baseUrl}/objects/${obj.id}`;

  return {
    title,
    description,
    openGraph: {
      title: `${obj.id} - ${obj.name}`,
      description,
      url: pageUrl,
      siteName: '16 Bit Weather',
      type: 'article',
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${obj.id} - ${obj.name}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${obj.id} - ${obj.name}`,
      description,
      images: [ogImage],
    },
    alternates: {
      canonical: pageUrl,
    },
  };
}

export default async function DeepSkyObjectPage({ params }: PageProps) {
  const { id } = await params;
  const obj = getCatalogObject(id);
  if (!obj) notFound();

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Stargazer', item: baseUrl },
      { '@type': 'ListItem', position: 2, name: 'Deep-sky catalog', item: `${baseUrl}/objects` },
      { '@type': 'ListItem', position: 3, name: obj.id, item: `${baseUrl}/objects/${obj.id}` },
    ],
  };
  return (
    <PageWrapper>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumb) }} />
      <ObjectDetail object={obj} related={related.get(obj.id) ?? []} />
    </PageWrapper>
  );
}
