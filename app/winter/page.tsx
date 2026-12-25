import { SectionTitle } from '@/components/section-title'
import Link from 'next/link'
import PageWrapper from '@/components/page-wrapper'
import WinterSeoContent from '@/components/winter/winter-seo-content'
import WinterWorkspace from '@/components/winter/winter-workspace'
import type { ReactElement } from 'react'

export default function WinterPage(): ReactElement {
  return <PageWrapper>
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-7">
      <header className="space-y-3">
        <SectionTitle scene="winter">
          <h1>Winter weather</h1>
        </SectionTitle>
        <p className="max-w-3xl text-sm sm:text-base text-muted-foreground leading-relaxed">Active NWS blizzard warnings and winter alerts, snow and ice probabilities, regional winter impacts, and your official local 72-hour forecast across the contiguous United States.</p>
        <div className="flex flex-wrap items-center gap-4">
          <a href="#winter-local-heading" className="inline-block py-2 text-sm font-semibold text-primary underline underline-offset-4">Find your local winter forecast ↓</a>
          <Link href="/radar" className="inline-block py-2 text-sm font-semibold text-primary underline underline-offset-4">Live &amp; 3h future radar →</Link>
        </div>
      </header>
      <WinterWorkspace />
    </div>
    <WinterSeoContent />
  </PageWrapper>
}
