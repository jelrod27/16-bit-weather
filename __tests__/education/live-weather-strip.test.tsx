import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'

import CloudDetail from '@/components/education/cloud-detail'
import CloudGuide from '@/components/education/cloud-guide'
import LiveWeatherStrip from '@/components/education/live-weather-strip'
import PhenomenonDetail from '@/components/education/phenomenon-detail'
import WeatherSystemDetail from '@/components/education/weather-system-detail'
import WeatherSystemGuide from '@/components/education/weather-system-guide'
import { cloudDatabase } from '@/data/cloud-types'
import { weatherPhenomena } from '@/data/fun-facts'
import { weatherSystemsDatabase } from '@/data/weather-systems'
import type { GuideContent } from '@/lib/education/content'

jest.mock('@/components/page-wrapper', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))

jest.mock('@/components/share-buttons', () => ({
  ShareButtons: () => <div data-testid="share-buttons" />,
}))

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}))

function assertLiveWeatherStripRendered(container: HTMLElement) {
  const section = within(container)
    .getByRole('heading', { name: 'Track Live Weather' })
    .closest('section')
  expect(section).not.toBeNull()
  expect(within(section!).getByRole('link', { name: /Live & 3h Future Radar/ })).toHaveAttribute('href', '/radar')
  expect(within(section!).getByRole('link', { name: /Active NWS Warnings/ })).toHaveAttribute('href', '/warnings')
  expect(within(section!).getByRole('link', { name: /City Climate Guides/ })).toHaveAttribute('href', '/weather')
  expect(
    within(container).getAllByRole('link').filter((link) => link.getAttribute('href') === '/radar'),
  ).toHaveLength(1)
  return section!
}

describe('LiveWeatherStrip', () => {
  it('renders the core live weather links and deduplicates extraLinks', () => {
    render(
      <LiveWeatherStrip
        extraLinks={[
          { href: '/radar', label: 'Duplicate radar' },
          { href: '/severe', label: 'Severe Weather Desk →' },
        ]}
      />,
    )

    const section = screen.getByRole('heading', { name: 'Track Live Weather' }).closest('section')!
    const hrefs = within(section).getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toEqual(['/radar', '/warnings', '/weather', '/severe'])
  })

  it('wires LiveWeatherStrip into CloudGuide and CloudDetail without duplicating /radar', () => {
    const cloud = cloudDatabase[0]
    const guide: GuideContent = {
      kind: 'cloud',
      slug: 'cirrus',
      title: cloud.name,
      summary: 'Summary.',
      body: 'Body.',
      reviewed: '2026-09-25',
      generated: '',
      diagrams: [],
      sources: [],
    }

    const guideRender = render(<CloudGuide cloud={cloud} guide={guide} />)
    assertLiveWeatherStripRendered(guideRender.container)
    expect(within(guideRender.container).getByRole('link', { name: 'Browse all clouds' })).toHaveAttribute(
      'href',
      '/cloud-types',
    )

    const detailRender = render(<CloudDetail cloud={cloud} />)
    assertLiveWeatherStripRendered(detailRender.container)
    expect(within(detailRender.container).getByRole('link', { name: 'Browse all clouds' })).toHaveAttribute(
      'href',
      '/cloud-types',
    )
  })

  it('wires LiveWeatherStrip into WeatherSystemGuide and WeatherSystemDetail with /severe intact', () => {
    const system = weatherSystemsDatabase[0]
    const guide: GuideContent = {
      kind: 'weather-system',
      slug: 'cyclones',
      title: system.name,
      summary: 'Summary.',
      body: 'Body.',
      reviewed: '2026-09-25',
      generated: '',
      diagrams: [],
      sources: [],
    }

    const guideRender = render(<WeatherSystemGuide system={system} guide={guide} />)
    const guideStrip = assertLiveWeatherStripRendered(guideRender.container)
    expect(within(guideStrip).getByRole('link', { name: /Severe Weather/ })).toHaveAttribute('href', '/severe')
    expect(within(guideRender.container).getByRole('link', { name: 'Browse all weather systems' })).toHaveAttribute(
      'href',
      '/weather-systems',
    )

    const detailRender = render(<WeatherSystemDetail system={system} />)
    const detailStrip = assertLiveWeatherStripRendered(detailRender.container)
    expect(within(detailStrip).getByRole('link', { name: /Severe Weather/ })).toHaveAttribute('href', '/severe')
    expect(within(detailRender.container).getByRole('link', { name: 'Browse all systems' })).toHaveAttribute(
      'href',
      '/weather-systems',
    )
  })

  it('wires LiveWeatherStrip into PhenomenonDetail outside Sources', () => {
    const phenomenon = weatherPhenomena[0]
    const { container } = render(<PhenomenonDetail phenomenon={phenomenon} />)
    assertLiveWeatherStripRendered(container)
    expect(within(container).getByRole('link', { name: 'Browse all phenomena' })).toHaveAttribute(
      'href',
      '/fun-facts',
    )
  })
})
