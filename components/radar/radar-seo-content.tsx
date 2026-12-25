import Link from 'next/link'

const BASE_URL = 'https://www.16bitweather.co'

export const RADAR_FAQS = [
  {
    question: 'What live and future radar data does 16 Bit Weather use?',
    answer:
      'Observed radar frames use RainViewer global precipitation composites (~2 hours of recent history). Across the contiguous United States, future radar extends up to 3 hours ahead in 15-minute steps using NOAA HRRR simulated reflectivity via Iowa Environmental Mesonet, paired with an Open-Meteo 15-minute live precipitation nowcast strip and NWS/SPC severe overlays.',
  },
  {
    question: 'Is the live and future weather radar free to use?',
    answer:
      'Yes. The radar terminal at 16bitweather.co is free — search any city, check whether rain or snow is arriving in the next two hours, animate past and CONUS future radar, and jump to warnings or severe outlook tools without an account.',
  },
  {
    question: 'How often does the radar update?',
    answer:
      'Observed RainViewer composites refresh every few minutes as new scans publish, Open-Meteo 15-minute nowcasts refresh every five minutes, and NOAA HRRR future radar updates hourly. Severe overlays pull live from NWS and SPC feeds.',
  },
  {
    question: 'Can I see tornado or severe thunderstorm warnings on the radar?',
    answer:
      'Yes. Enable NWS alert overlays on the map or open the Warnings command center for filtered tornado, severe thunderstorm, flood, and winter alerts with map context.',
  },
] as const

export function buildRadarFaqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: RADAR_FAQS.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  }
}

/**
 * Server-rendered crawlable copy for /radar. Keep the guide reachable below the map.
 */
export default function RadarSeoContent() {
  return (
    <article
      className="mx-auto max-w-3xl px-4 py-8 text-sm leading-relaxed text-foreground"
      aria-label="About the live weather radar"
      data-testid="radar-seo-content"
    >
      <h1 className="mb-4 text-2xl font-bold font-mono text-primary">
        Live &amp; 3-Hour Future Weather Radar Map — Precipitation Nowcast &amp; Severe Overlays
      </h1>
      <p className="mb-4">
        Track rain, snow, and thunderstorms with live global precipitation radar from RainViewer,
        a 15-minute precipitation nowcast strip for the next two hours, and up to 3 hours of CONUS
        NOAA HRRR future radar projections. Search any city, scrub across observed and future
        frames, and layer NWS warnings, SPC outlooks, and storm reports.
      </p>
      <p className="mb-4">
        Use this page as your radar command center during active weather: zoom to your location,
        watch precipitation echoes move, then jump to the{' '}
        <Link href="/warnings" prefetch={false} className="text-primary underline underline-offset-2">
          Warnings command center
        </Link>{' '}
        for filtered NWS alerts or the{' '}
        <Link href="/severe" prefetch={false} className="text-primary underline underline-offset-2">
          Severe Weather outlook
        </Link>{' '}
        for SPC convective outlook maps and live warning panels.
      </p>
      <p className="mb-6">
        Data sources include RainViewer radar composites, National Weather Service alert polygons,
        Storm Prediction Center outlooks, and Iowa Environmental Mesonet storm reports. All overlays
        are free on {BASE_URL.replace('https://', '')} — no account required.
      </p>

      <h2 className="mb-3 text-lg font-semibold font-mono text-foreground">Radar FAQ</h2>
      <dl className="space-y-4">
        {RADAR_FAQS.map((faq) => (
          <div key={faq.question}>
            <dt className="font-semibold text-foreground">{faq.question}</dt>
            <dd className="mt-1 text-muted-foreground">{faq.answer}</dd>
          </div>
        ))}
      </dl>
    </article>
  )
}
