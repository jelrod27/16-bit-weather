import { render, screen } from '@testing-library/react'
import { SectionTitle } from '@/components/section-title'
import { HomeLink } from '@/components/home-link'

describe('shared page identity', () => {
  it('preserves the page heading and keyboard focus target while hiding the illustration', () => {
    const { container } = render(
      <SectionTitle scene="city">
        <h1 id="news-overview-title" tabIndex={-1}>Earth &amp; space news</h1>
      </SectionTitle>
    )
    const title = screen.getByRole('heading', { level: 1, name: 'Earth & space news' })
    expect(title).toHaveAttribute('id', 'news-overview-title')
    title.focus()
    expect(title).toHaveFocus()
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('keeps the map exit named when only the pixel icon is visible', () => {
    render(<HomeLink compact />)
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
  })
})
