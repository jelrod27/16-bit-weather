import Link from 'next/link'
import { readSkyContext } from '@/lib/sky/context'
import { safeJsonLd } from '@/lib/utils'
import SkyReading from './sky-reading'
import type { Metadata } from 'next'
import type { ReactElement } from 'react'

interface SkyPageProps { searchParams: Promise<Record<string, string | string[] | undefined>> }

const url = 'https://www.16bitweather.co/read-your-sky'
const title = 'Read Your Sky | Cloud Cover Explained'
const description = 'Learn to read cloud cover percentages and cloud layers. Choose a place to compare its current sky estimate with the next two hours.'
const image = '/api/og?title=Read+Your+Sky&subtitle=Cloud+Cover+Explained'

function isPersonalized(params: Awaited<SkyPageProps['searchParams']>): boolean {
  return ['lat', 'lon', 'label', 'tz', 'returnTo'].some(key => Object.hasOwn(params, key))
}

export async function generateMetadata({ searchParams }: SkyPageProps): Promise<Metadata> {
  return {
    title, description,
    alternates: { canonical: url },
    robots: { index: !isPersonalized(await searchParams), follow: true },
    openGraph: { title, description, url, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

function SkyGuide(): ReactElement {
  return (
    <section className="forecast-surface space-y-3 p-4 text-sm leading-relaxed">
      <h2 className="forecast-title">How to read cloud cover</h2>
      <p>Imagine dividing the sky into four equal parts. If clouds cover three of them, that’s about 75% cloud cover. The same percentage could describe a sheet of cloud with one large opening or scattered patches with many small gaps.</p>
      <h3 className="font-semibold">Why cloud layers can add up to more than 100%</h3>
      <p>Low clouds can hide higher ones. If low clouds cover half the sky and high clouds cover the same half, you still see half of the sky covered. Use the total for the overall view and the layers for clues about height.</p>
      <h3 className="font-semibold">Will it rain in the next two hours?</h3>
      <p>Cloud cover measures area. Rain probability describes the chance of precipitation. Even an overcast sky can stay dry. Compare the hourly estimates above after choosing a place, then check <Link href="/radar" className="text-primary underline">precipitation radar</Link> for nearby showers.</p>
      <p>For a closer look at shapes, compare <Link href="/education/cloud-types/stratus" className="text-primary underline">low stratus sheets</Link> with <Link href="/education/cloud-types/cirrus" className="text-primary underline">high cirrus streaks</Link>.</p>
    </section>
  )
}

export default async function SkyPage({ searchParams }: SkyPageProps): Promise<ReactElement> {
  const query = await searchParams
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (typeof value === 'string') params.set(key, value)
  const context = readSkyContext(params)
  return (
    <SkyReading key={JSON.stringify(context)} context={context}>
      {!isPersonalized(query) && <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd({
          '@context': 'https://schema.org', '@type': 'WebPage', url, name: title, description,
        }) }} />
        <SkyGuide />
      </>}
    </SkyReading>
  )
}
