import Link from 'next/link'
import { safeJsonLd } from '@/lib/utils'

export const WARNINGS_FAQS = [
  {
    question: 'What warnings does the warning desk show?',
    answer:
      'Active National Weather Service warnings, watches and advisories for the United States — Tornado, Severe Thunderstorm, Flash Flood, winter, marine, and heat products — each with its official headline, hazard, impacts, instruction, and alert polygon.',
  },
  {
    question: 'How does the desk decide which warnings are local to me?',
    answer:
      'We check the NWS warning polygon first. When a polygon is missing, the NWS point feed can confirm a matching area. Nearby alerts are listed separately.',
  },
  {
    question: 'What does US alert activity measure?',
    answer: 'When national totals are available, each identified NWS event counts once, even when different areas have their own messages. History compares five-minute observations of warnings. Missing observations leave gaps. The totals describe issued alerts across the US and its waters. They cannot tell you the danger at your pin.',
  },
  {
    question: 'How fresh is the warning data?',
    answer:
      'We check the national NWS feed every minute. We hide current totals when checks are delayed and show gaps in the five-minute history. Local checks run separately.',
  },
  {
    question: 'Can I be notified when a warning covers my location?',
    answer:
      'Yes. Bitwatch sends email and optional browser push Delivery for a Protected Place with no account required. It is a supplemental heads-up only — it does not replace Wireless Emergency Alerts, NOAA Weather Radio, or instructions from local officials.',
  },
] as const

export function buildWarningsFaqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: WARNINGS_FAQS.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  }
}

/**
 * Server-rendered crawlable copy for /warnings. The live desk bails out of
 * SSR (it reads search params), so this section carries the page's evergreen
 * explanation of what the warning desk is and how to read it.
 */
export default function WarningsSeoContent() {
  return (
    <section
      className="mx-auto max-w-3xl px-4 py-10 font-mono text-sm leading-relaxed text-muted-foreground"
      aria-labelledby="warnings-seo-heading"
      data-testid="warnings-seo-content"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(buildWarningsFaqJsonLd()) }}
      />
      <h2
        id="warnings-seo-heading"
        className="mb-4 text-xl font-bold uppercase tracking-wide text-primary"
      >
        About the NWS warning desk
      </h2>
      <p className="mb-4 text-foreground">
        Check a place to read the official warning for that area. Tornado, Flash Flood and
        Severe Thunderstorm Warnings lead the list. Nearby alerts within about 50 miles appear
        separately. Browse the national list to see hazards across the US.
      </p>
      <p className="mb-4 text-foreground">
        Open any Warning Event for the full official text — hazard, source, impacts, and the NWS
        instruction — beside the alert polygon on a map, Storm Prediction Center Day 1 risk context,
        and recent storm reports. Ended, expired, and cancelled events drop out of the ranked lists
        when the feed refreshes. Expiry alone cannot confirm an all clear.
      </p>
      <p className="mb-6 text-foreground">
        The desk is free and needs no account. To be told about a warning instead of checking for
        one, subscribe to{' '}
        <Link href="/alerts" className="text-primary underline underline-offset-2">
          Bitwatch alerts
        </Link>
        , watch the storms themselves on{' '}
        <Link href="/radar" className="text-primary underline underline-offset-2">
          live radar
        </Link>
        , or read the day ahead on the{' '}
        <Link href="/severe" className="text-primary underline underline-offset-2">
          severe weather outlook
        </Link>
        . Review storm terminology in the{' '}
        <Link href="/education/glossary" className="text-primary underline underline-offset-2">
          weather glossary
        </Link>
        , practice reading radar in{' '}
        <Link href="/education/weather-skills" className="text-primary underline underline-offset-2">
          weather skills lessons
        </Link>
        , or follow active advisories on the{' '}
        <Link href="/news" className="text-primary underline underline-offset-2">
          hazard news wire
        </Link>
        .
      </p>

      <h3 className="mb-3 text-lg font-semibold text-primary">Warnings FAQ</h3>
      <dl className="space-y-4">
        {WARNINGS_FAQS.map((faq) => (
          <div key={faq.question}>
            <dt className="font-semibold text-foreground">{faq.question}</dt>
            <dd className="mt-1">{faq.answer}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
