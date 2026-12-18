import { renderToStaticMarkup } from 'react-dom/server'
import type { ComponentProps } from 'react'
import PageWrapper from '@/components/page-wrapper'
import FeaturedCityLinks from '@/components/featured-city-links'
import { getFeaturedCities } from '@/lib/featured-city-links'

jest.mock('@/components/navigation', () => () => null)
jest.mock('next/dynamic', () => () => () => null)
jest.mock('next/link', () => function TestLink({
  prefetch, ...props
}: ComponentProps<'a'> & { prefetch?: boolean }) {
  return <a {...props} data-prefetch={String(prefetch)} />
})

it('retains crawlable city anchors and disables prefetch on secondary links', () => {
  const markup = renderToStaticMarkup(
    <PageWrapper>
      <FeaturedCityLinks />
      <FeaturedCityLinks variant="footer" limit={3} />
    </PageWrapper>
  )
  const doc = new DOMParser().parseFromString(markup, 'text/html')
  const cities = getFeaturedCities().map(city => '/weather/' + city.slug)
  const paths = (selector: string) => Array.from(doc.querySelectorAll(selector), a => a.getAttribute('href'))
  expect(paths('main a')).toEqual(['/weather', ...cities, ...cities.slice(0, 3)])
  expect(paths('footer a[href^="/weather/"]')).toEqual(cities.slice(0, 10))
  expect(paths('footer a')).toEqual(expect.arrayContaining(['/blog', '/hourly', '/news', '/space-weather']))
  expect(paths('a[rel="nofollow"]')).toEqual(['/hourly'])
  for (const link of doc.querySelectorAll('footer a, main a[href^="/weather/"]')) {
    expect(link.getAttribute('data-prefetch')).toBe('false')
    expect(link.textContent?.trim()).toBeTruthy()
  }
})

jest.mock('@/lib/auth', () => ({
  useAuth: () => ({ isInitialized: true, user: null }),
}))

it('keeps the signed-out navigation link clickable without prefetching auth', async () => {
  const { default: AuthButton } = await import('@/components/auth/auth-button')
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<AuthButton />), 'text/html')
  expect(doc.querySelector('a[href="/auth"]')?.getAttribute('data-prefetch')).toBe('false')
})
