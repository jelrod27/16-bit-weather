import { Suspense } from 'react'
import { HomeLink } from '@/components/home-link'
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
      <RadarSeoContent />
      <Suspense
        fallback={
          <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
            Loading radar…
            <HomeLink />
          </div>
        }
      >
        <RadarClient />
      </Suspense>
    </>
  )
}
