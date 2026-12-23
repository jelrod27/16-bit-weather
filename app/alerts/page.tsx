import type { Metadata } from 'next'
import { Suspense } from 'react'
import PageWrapper from '@/components/page-wrapper'
import AlertsSeoContent from '@/components/alerts/alerts-seo-content'
import AlertsLanding from './alerts-landing'

const BASE_URL = 'https://www.16bitweather.co'

const OG_IMAGE = '/api/og?title=Bitwatch&subtitle=Free+NWS+Email+and+Browser+Alerts'

export const metadata: Metadata = {
  title: 'Bitwatch — Free NWS Email & Browser Alerts',
  description:
    'Get US NWS Tornado, Severe Thunderstorm, and Flash Flood warnings by email or browser push. No account. Polygon match on your pin. Supplemental heads-up only.',
  openGraph: {
    title: 'Bitwatch | 16 Bit Weather',
    description:
      'Free guest email and browser alerts for US NWS warnings that cover your pin. No account required.',
    url: `${BASE_URL}/alerts`,
    siteName: '16 Bit Weather',
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'Bitwatch NWS warning alerts' }],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Bitwatch | 16 Bit Weather',
    description: 'Get NWS warnings for your location by email or browser push. No account required.',
    images: [OG_IMAGE],
  },
  alternates: { canonical: `${BASE_URL}/alerts` },
}

export default function AlertsPage() {
  return (
    <PageWrapper>
      {/* Server-rendered heading and explainer: AlertsLanding is client-only, so
          without this the prerendered <main> is just the loading state. */}
      <header className="max-w-3xl mx-auto px-4 pt-10 space-y-3 font-mono">
        <p className="text-xs uppercase tracking-[0.25em] text-primary">Bitwatch</p>
        <h1 className="text-3xl font-bold uppercase">Free NWS warning alerts</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Email and optional browser push when a National Weather Service Tornado, Severe
          Thunderstorm, or Flash Flood Warning covers your pin. No account. Supplemental only — this
          does not replace Wireless Emergency Alerts, NOAA Weather Radio, or local officials.
        </p>
      </header>
      <Suspense
        fallback={
          <div className="max-w-3xl mx-auto px-4 py-10 font-mono text-muted-foreground animate-pulse">
            Loading Bitwatch…
          </div>
        }
      >
        <AlertsLanding />
      </Suspense>
      <AlertsSeoContent />
    </PageWrapper>
  )
}
