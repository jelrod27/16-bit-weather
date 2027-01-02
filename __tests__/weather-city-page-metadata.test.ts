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

  it.each([
    ['london', 'GB', 51.50853], ['paris', 'FR', 48.85341], ['toronto', 'CA', 43.65333],
    ['sydney', 'AU', -33.86785], ['tokyo', 'JP', 35.6895],
  ])('uses the forecast point and country for %s', async (slug, country, latitude) => {
    const page = await CityWeatherPage({ params: makeParams(String(slug)) })
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(page)
    const { about } = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(about.address.addressCountry).toBe(country)
    expect(about.geo.latitude).toBe(latitude)
  })

  it.each([
    ['virginia-beach-va', 'best-time-to-visit', 'Best time to visit Virginia Beach', 'peak hurricane season'],
    ['boston-ma', 'summer-humidity', 'Is Boston humid in summer?', 'July and August'],
  ])('links directly to the featured answer in the initial %s guide', async (city, id, label, preview) => {
    const html = document.createElement('div')
    html.innerHTML = renderToStaticMarkup(await CityWeatherPage({ params: makeParams(city) }))
    const link = html.querySelector(`a[href="#${id}"]`)
    expect(link).toHaveTextContent(label)
    expect(link?.parentElement).toHaveTextContent(preview)
    expect(html.querySelectorAll(`#${id}`)).toHaveLength(1)
    expect(html.querySelector(`details[open] #${id}`)).toHaveTextContent(label)
  })

  it('shows Sea-Tac precipitation amounts and wet-day criteria before the temperature table', async () => {
    const html = document.createElement('div')
    html.innerHTML = renderToStaticMarkup(await CityWeatherPage({ params: makeParams('seattle-wa') }))
    const summary = html.querySelector('.climate-months table')?.previousElementSibling
    expect(summary).toHaveTextContent('39.34 inches')
    expect(summary).toHaveTextContent('November is the wettest month')
    expect(summary).toHaveTextContent('156 days a year bring at least 0.01 inch')
    expect(html.querySelector('.climate-months a')).toHaveAttribute('href', expect.stringContaining('USW00024233.csv'))
  })

  it('shows a previously collapsed city’s seasonal comparison in the initial document', async () => {
    const html = document.createElement('div')
    html.innerHTML = renderToStaticMarkup(await CityWeatherPage({ params: makeParams('buffalo-ny') }))
    expect(html.querySelector('#city-climate-guide')).toHaveAttribute('open')
    expect(html.querySelector('#city-climate-guide')).toHaveTextContent('Average highs peak')
  })

  it('keeps the climate guide readable while the live client is suspended', async () => {
    const page = await CityWeatherPage({ params: makeParams('atlanta-ga') })
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(page)

    expect(container.querySelector('h1')).toHaveTextContent('Atlanta')
    expect(container.querySelector('a[href="/"]')).toHaveTextContent('Home')
    expect(container.querySelector('#city-climate-guide')).toHaveAttribute('open')
    expect(container.querySelectorAll('tbody td')).toHaveLength(24)
    expect(container.querySelectorAll('tbody th[scope="row"]')).toHaveLength(12)
    expect(container.querySelectorAll('.monthly-track[aria-hidden="true"]')).toHaveLength(12)
    expect(container.querySelector('table caption')).toHaveTextContent('Atlanta, GA in °F')
    expect(container.querySelector('#city-climate-guide summary h2')).toHaveTextContent('Atlanta, GA climate guide')
    expect(container.querySelector('#city-climate-guide article h3')).toHaveTextContent('Monthly averages')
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

it('publishes a UK climate guide for London without changing similarly named cities', async () => {
  const params = Promise.resolve({ city: 'london' })
  const metadata = await generateMetadata({ params })
  expect(metadata.alternates?.canonical).toBe('https://www.16bitweather.co/weather/london')
  expect(metadata.description).toContain('Heathrow')
  const page = document.createElement('div')
  page.innerHTML = renderToStaticMarkup(await CityWeatherPage({ params }))
  expect(page.querySelector('table caption')).toHaveTextContent('London, England in °C')
  expect(page.querySelectorAll('tbody tr')).toHaveLength(12)
  expect(page.querySelector('a[href*="metoffice.gov.uk/research"]')).not.toBeNull()
  expect(page).not.toHaveTextContent('NWS Warnings')
  const other = await generateMetadata({ params: Promise.resolve({ city: 'london-ontario-canada' }) })
  expect(other.robots).toMatchObject({ index: false })
})
