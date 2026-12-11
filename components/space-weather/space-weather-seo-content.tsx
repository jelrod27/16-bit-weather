import Link from 'next/link'
import { SPACE_WEATHER_INTENTS, intentHref } from '@/lib/space-weather/intents'
import { formatSwpcTimeTag } from '@/lib/space-weather/time-tag'

const BASE_URL = 'https://www.16bitweather.co'

export const SPACE_WEATHER_FAQS = [
  {
    question: 'What is a space weather monitor?',
    answer:
      'A space weather monitor tracks solar and geomagnetic conditions in near real time — solar flares (X-ray flux), the planetary Kp index, solar wind speed and density, sunspots, and aurora outlooks — so you can see storm risk as it develops.',
  },
  {
    question: 'What does the Kp index measure?',
    answer:
      'The Kp index is a 0–9 scale of global geomagnetic activity. Higher Kp means a stronger geomagnetic storm and a better chance of aurora at lower latitudes. Live Kp and recent history are shown on this page from NOAA SWPC data.',
  },
  {
    question: 'How do I track solar flares and solar storms?',
    answer:
      'Watch GOES X-ray flux for flare class (C, M, X), check SWPC scales for radio blackout and radiation storm levels, and follow solar wind and Kp for geomagnetic response. This solar flare monitor and storm tracker combines those feeds in one terminal.',
  },
  {
    question: 'Where does 16 Bit Weather get space weather data?',
    answer:
      'Primary sources are NOAA Space Weather Prediction Center (scales, Kp, solar wind, alerts), NASA SDO imagery, and ESA/NASA SOHO coronagraph frames. Data refreshes automatically while you keep the page open.',
  },
] as const

export function buildSpaceWeatherFaqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: SPACE_WEATHER_FAQS.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  }
}

export function buildSpaceWeatherAppJsonLd(dateModified?: string): {
  '@context': string
  '@type': 'WebApplication'
  name: string
  description: string
  url: string
  applicationCategory: string
  operatingSystem: string
  dateModified?: string
  offers: { '@type': 'Offer'; price: string; priceCurrency: string }
} {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Space Weather Monitor',
    description:
      'Free solar flare monitor and space weather tracker with live Kp index, solar wind, aurora forecast, and geomagnetic storm alerts.',
    url: `${BASE_URL}/space-weather`,
    applicationCategory: 'WeatherApplication',
    operatingSystem: 'Any',
    ...(dateModified ? { dateModified } : {}),
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  }
}

interface SpaceWeatherSeoContentProps {
  kp?: number | null
  kpTimeTag?: string | null
  kpIsEstimate?: boolean
}

/**
 * Server-rendered crawlable copy for /space-weather. Renders below the
 * interactive terminal so Google can index monitor/tracker intent copy.
 */
export default function SpaceWeatherSeoContent({
  kp = null,
  kpTimeTag = null,
  kpIsEstimate = false,
}: SpaceWeatherSeoContentProps) {
  const updated = kpTimeTag ? formatSwpcTimeTag(kpTimeTag) : null

  return (
    <article
      className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed text-weather-muted font-mono"
      aria-label="About the space weather monitor"
      data-testid="space-weather-seo-content"
    >
      {kp != null && updated ? (
        <p className="mb-4 text-weather-text">
          {kpIsEstimate ? 'Latest NOAA SWPC running Kp estimate:' : 'Last NOAA SWPC Kp reading:'}{' '}
          <strong className="text-weather-primary">{kp.toFixed(1)}</strong>
          {' '}at{' '}
          <time dateTime={updated.iso}>{updated.label}</time>
          .
        </p>
      ) : null}
      <h2 className="mb-4 text-xl font-bold text-weather-primary uppercase tracking-wide">
        Solar Flare Monitor &amp; Space Weather Tracker
      </h2>
      <p className="mb-4 text-weather-text">
        Use this free space weather monitor to follow solar activity in real time: X-ray flare
        class, planetary Kp index, solar wind plasma, sunspot regions, SWPC scales, and aurora
        forecast guidance. It is built for anyone watching geomagnetic storms — from aurora
        chasers to radio operators and aviation weather hobbyists.
      </p>
      <p className="mb-4 text-weather-text">
        Start with current scales and alerts, then drill into Kp history, solar wind speed, and
        flare timelines. Pair storm watches with the{' '}
        <Link href="/stargazer" className="text-weather-primary underline underline-offset-2">
          Stargazer sky forecast
        </Link>{' '}
        when aurora potential rises, or read the weekly context on the{' '}
        <Link href="/blog" className="text-weather-primary underline underline-offset-2">
          weather blog
        </Link>
        . Follow incoming NASA and NOAA bulletins on the{' '}
        <Link href="/news?category=space" className="text-weather-primary underline underline-offset-2">
          space weather news wire
        </Link>{' '}
        or explore sky science in the{' '}
        <Link href="/education" className="text-weather-primary underline underline-offset-2">
          education hub
        </Link>
        .
      </p>
      <p className="mb-6 text-weather-text">
        All feeds on {BASE_URL.replace('https://', '')}/space-weather are free and update while the
        page is open — no account required.
      </p>

      <h3 className="mb-3 text-lg font-semibold text-weather-primary">Space Weather FAQ</h3>
      <dl className="space-y-4">
        {SPACE_WEATHER_FAQS.map((faq) => (
          <div key={faq.question}>
            <dt className="font-semibold text-weather-text">{faq.question}</dt>
            <dd className="mt-1">{faq.answer}</dd>
          </div>
        ))}
      </dl>

      {/* The hub answers every space-weather question at once, which is why it
          ranks for none of them. These pages each take one. */}
      <h3 className="mb-3 mt-8 text-lg font-semibold text-weather-primary">
        Go deeper on one reading
      </h3>
      <ul className="space-y-1.5">
        {SPACE_WEATHER_INTENTS.map((intent) => (
          <li key={intent.slug}>
            <Link
              href={intentHref(intent.slug)}
              className="text-weather-primary underline underline-offset-2"
            >
              {intent.label}
            </Link>
            <span className="text-weather-muted"> — {intent.blurb}</span>
          </li>
        ))}
      </ul>
    </article>
  )
}
