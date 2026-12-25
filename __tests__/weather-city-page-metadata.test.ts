/**
 * Unit tests for weather/[city]/page.tsx metadata generation.
 */

import { renderToStaticMarkup } from 'react-dom/server'
import CityWeatherPage, { generateMetadata } from '@/app/weather/[city]/page'
import { cityData, getCityEnrichment } from '@/lib/cities'

// Reproduce prerendering's client bailout without executing weather requests.
jest.mock('@/app/weather/[city]/client', () => ({
  __esModule: true,
  default: () => { throw new Promise(() => {}) },
}))

describe('weather/[city]/page generateMetadata', () => {
  const makeParams = (city: string) => Promise.resolve({ city })

  it('returns rich climate-focused metadata for predefined catalog cities', async () => {
    const slug = Object.keys(cityData)[0]
    const city = cityData[slug]
    const metadata = await generateMetadata({ params: makeParams(slug) })

    expect(metadata.title).toContain(city.name)
    expect(metadata.title).toContain('Climate')
    expect(metadata.description).toContain('climate')
    expect(metadata.alternates?.canonical).toBe(`https://www.16bitweather.co/weather/${slug}`)
    expect(metadata.openGraph?.images).toBeDefined()
    expect(metadata.twitter).toEqual(expect.objectContaining({ card: 'summary_large_image' }))
  })

  it('uses year-round wording for priority SEO cities', async () => {
    const metadata = await generateMetadata({ params: makeParams('boston-ma') })
    expect(metadata.title).toContain('Year-Round Weather')
  })

  it('noindexes unknown city slugs with a canonical URL', async () => {
    const metadata = await generateMetadata({ params: makeParams('not-a-catalog-city') })

    expect(metadata.robots).toEqual({ index: false, follow: true })
    expect(metadata.alternates?.canonical).toBe(
      'https://www.16bitweather.co/weather/not-a-catalog-city',
    )
  })

  it('uses 16bitweather.co URLs and dynamic OG images in metadata', async () => {
    const metadata = await generateMetadata({ params: makeParams('denver-co') })
    const metaStr = JSON.stringify(metadata)

    expect(metaStr).not.toContain('16-bit-weather.vercel.app')
    expect(metaStr).not.toContain('og-image.png')
    expect(metaStr).toContain('/api/og?')
  })

  it('keeps the climate guide readable while the live client is suspended', async () => {
    const page = await CityWeatherPage({ params: makeParams('atlanta-ga') })
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(page)

    expect(container.querySelector('h1')).toHaveTextContent('Atlanta')
    expect(container.querySelector('a[href="/"]')).toHaveTextContent('Home')
    expect(container.querySelector('#city-climate-guide')).toHaveAttribute('open')
    expect(container.querySelectorAll('tbody td')).toHaveLength(24)
    expect(container.querySelector('a[href*="USW00013874.csv"]')).not.toBeNull()
    expect(container.querySelector('a[href="/radar"]')).not.toBeNull()
  })

  it('links the visible city breadcrumb and structured trail to the same directory', async () => {
    const page = await CityWeatherPage({ params: makeParams('atlanta-ga') })
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(page)

    const breadcrumb = container.querySelector('#city-climate-guide nav[aria-label="Breadcrumb"]')
    expect(breadcrumb?.querySelector('a[href="/weather"]')).toHaveTextContent('City climate guides')
    expect(breadcrumb?.querySelector('[aria-current="page"]')).toHaveTextContent('Atlanta, GA')
    const webPage = Array.from(container.querySelectorAll('script[type="application/ld+json"]'))
      .map(script => JSON.parse(script.textContent ?? '{}'))
      .find(data => data['@type'] === 'WebPage')
    expect(webPage.breadcrumb).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.16bitweather.co' },
        { '@type': 'ListItem', position: 2, name: 'City climate guides', item: 'https://www.16bitweather.co/weather' },
        { '@type': 'ListItem', position: 3, name: 'Atlanta, GA', item: 'https://www.16bitweather.co/weather/atlanta-ga' },
      ],
    })
  })

  it.each([
    ['pittsburgh-pa', 'USW00094823.csv'],
    ['chicago-il', 'USW00094846.csv'],
    ['boston-ma', 'USW00014739.csv'],
    ['new-york-ny', 'USW00094728.csv'],
    ['miami-fl', 'USW00012839.csv'],
    ['denver-co', 'USW00003017.csv'],
  ])('renders verified NOAA/NCEI 1991-2020 normals source for %s', async (slug, stationCsv) => {
    const page = await CityWeatherPage({ params: makeParams(slug) })
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(page)

    expect(container.querySelector('#city-climate-guide')).toHaveAttribute('open')
    expect(container.querySelector(`a[href*="${stationCsv}"]`)).not.toBeNull()
    expect(container.querySelector('a[href="/radar"]')).not.toBeNull()
  })

  it('verifies NOAA/NCEI 1991-2020 normals and climateSource for all 48 catalog cities', () => {
    const slugs = Object.keys(cityData)
    expect(slugs).toHaveLength(48)

    for (const slug of slugs) {
      const enrichment = getCityEnrichment(slug)
      expect(enrichment).not.toBeNull()
      expect(enrichment!.monthlyHighs).toHaveLength(12)
      expect(enrichment!.monthlyLows).toHaveLength(12)

      for (let i = 0; i < 12; i += 1) {
        expect(Number.isFinite(enrichment!.monthlyHighs[i])).toBe(true)
        expect(Number.isFinite(enrichment!.monthlyLows[i])).toBe(true)
        expect(enrichment!.monthlyHighs[i]).toBeGreaterThanOrEqual(enrichment!.monthlyLows[i])
      }

      expect(enrichment!.climateSource?.label).toContain('NOAA/NCEI')
      expect(enrichment!.climateSource?.label).toContain('1991–2020 normals')
      expect(enrichment!.climateSource?.url).toMatch(
        /^https:\/\/www\.ncei\.noaa\.gov\/data\/normals-monthly\/1991-2020\/access\/[A-Z0-9]+\.csv$/,
      )
    }
  })
})
