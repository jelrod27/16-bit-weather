/**
 * 16-Bit Weather Platform - Severe Weather Page
 *
 * SPC convective outlook maps + filtered NWS alerts for severe
 * thunderstorm, tornado, wind, hail, and flood warnings. Server component
 * with a client leaf (SevereAlerts) for live alert polling.
 */
import { SectionTitle } from '@/components/section-title'
import { Suspense } from 'react';
import RainfallPanel from '@/components/severe/rainfall-outlook';
import Link from 'next/link';
import PageWrapper from '@/components/page-wrapper';
import SPCOutlookTabs from '@/components/severe/SPCOutlookTabs';
import { ShareButtons } from '@/components/share-buttons';
import SevereSeoContent from '@/components/severe/severe-seo-content';
import SevereAlerts from './severe-alerts';

export default function SeverePage() {
  return (
    <PageWrapper>
      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        <div className="space-y-2">
          <SectionTitle scene="storm">
            <h1>Severe weather</h1>
          </SectionTitle>
          <p className="text-sm font-mono text-muted-foreground tracking-wider">SPC storm outlooks and active warnings.</p>
          <ShareButtons
            config={{
              title: 'Severe Weather Outlook',
              text: 'Severe weather outlook -- SPC convective outlooks and NWS alerts at 16bitweather.co',
              url: 'https://www.16bitweather.co/severe',
            }}
            className="mt-3"
          />
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
            <Link
              href="/radar"
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 font-semibold text-primary hover:bg-primary/20 transition-colors"
            >
              Open Live + 3h Future Radar →
            </Link>
            <Link
              href="/warnings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-muted-foreground hover:bg-card/80 hover:text-foreground transition-colors"
            >
              All NWS Warnings →
            </Link>
          </div>
        </div>

        {/* SPC Convective Outlook Map — component is itself client-side */}
        <section id="spc-outlook" className="scroll-mt-24" aria-label="Storm Prediction Center outlook maps">
          <Suspense fallback={<div className="min-h-[500px]">Loading SPC maps…</div>}>
            <SPCOutlookTabs />
          </Suspense>
        </section>

        {/* Alerts panel — polls every 5 min */}
        <SevereAlerts />
        <Suspense fallback={<div id="rainfall">Loading rainfall outlook…</div>}>
          <RainfallPanel />
        </Suspense>
      </div>

      {/* Evergreen crawlable copy — the maps and alert list above are client-only */}
      <SevereSeoContent />
    </PageWrapper>
  );
}
