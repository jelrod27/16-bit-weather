import Link from 'next/link'

export interface LiveWeatherLink {
  href: string
  label: string
}

interface LiveWeatherStripProps {
  extraLinks?: LiveWeatherLink[]
}

const CORE_LINKS: readonly LiveWeatherLink[] = [
  { href: '/radar', label: 'Live & 3h Future Radar →' },
  { href: '/warnings', label: 'Active NWS Warnings →' },
  { href: '/weather', label: 'City Climate Guides →' },
]

/**
 * Compact live-weather tool strip shared by education guides and detail pages.
 * Pure component (no hooks, no fs) using standard next/link so it works in
 * both server guides and client detail islands without altering returnTo links.
 */
export default function LiveWeatherStrip({ extraLinks }: LiveWeatherStripProps) {
  const seen = new Set(CORE_LINKS.map((link) => link.href))
  const extras = (extraLinks ?? []).filter((link) => {
    if (seen.has(link.href)) return false
    seen.add(link.href)
    return true
  })
  const links = [...CORE_LINKS, ...extras]

  return (
    <section
      className="mt-10 pt-6 border-t border-subtle"
      aria-labelledby="track-live-weather"
    >
      <h2 id="track-live-weather" className="guide-eyebrow">
        Track Live Weather
      </h2>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 guide-data">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="underline underline-offset-2"
              style={{ color: 'var(--weather-primary)' }}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
