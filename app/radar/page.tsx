import { Suspense } from 'react'
import { RadarLoading } from './radar-loading'
import { safeJsonLd } from '@/lib/utils'
import RadarSeoContent, { buildRadarFaqJsonLd } from '@/components/radar/radar-seo-content'
import RadarClient from './radar-client'

export default function RadarPage() {
  const faqJsonLd = buildRadarFaqJsonLd()

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }}
      />
      <Suspense fallback={<RadarLoading />}>
        <RadarClient />
      </Suspense>
      <RadarSeoContent />
    </>
  )
}
