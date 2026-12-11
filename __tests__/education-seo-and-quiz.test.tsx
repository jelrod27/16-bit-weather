import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'

import CloudAltitudeStack, { CLOUD_QUIZ_QUESTIONS } from '@/components/education/cloud-altitude-stack'
import EducationGlossaryLayout from '@/app/education/glossary/layout'
import { metadata as weatherSkillsMetadata } from '@/app/education/weather-skills/page'
import { metadata as funFactsMetadata } from '@/app/fun-facts/layout'
import { dynamicParams as cloudDynamicParams } from '@/app/education/cloud-types/[slug]/page'
import { dynamicParams as phenomenonDynamicParams } from '@/app/education/phenomena/[slug]/page'
import { dynamicParams as systemDynamicParams } from '@/app/education/weather-systems/[slug]/page'
import { getAllConcepts } from '@/lib/weather-concepts'
import { getAllMetrics } from '@/lib/weather-definitions'

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

jest.mock('@/components/featured-city-links', () => ({
  __esModule: true,
  default: () => <div data-testid="featured-city-links" />,
}))

jest.mock('@/components/education/weather-learning-link', () => ({
  __esModule: true,
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}))

describe('Education SEO metadata & ADR-0001 containment', () => {
  it('enforces dynamicParams = false on all three shareable guide routes', () => {
    expect(cloudDynamicParams).toBe(false)
    expect(phenomenonDynamicParams).toBe(false)
    expect(systemDynamicParams).toBe(false)
  })

  it('provides OpenGraph and Twitter cards on /education/weather-skills', () => {
    expect(weatherSkillsMetadata.openGraph).toBeDefined()
    expect((weatherSkillsMetadata.openGraph as { type?: string }).type).toBe('website')
    expect(weatherSkillsMetadata.twitter).toBeDefined()
  })

  it('uses website OpenGraph type on /fun-facts collection page', () => {
    expect((funFactsMetadata.openGraph as { type?: string }).type).toBe('website')
  })

  it('syncs all metrics and storm concepts into Glossary DefinedTermSet schema', () => {
    const { container } = render(
      <EducationGlossaryLayout>
        <div>Glossary body</div>
      </EducationGlossaryLayout>,
    )
    const script = container.querySelector('script[type="application/ld+json"]')
    expect(script).not.toBeNull()
    const parsed = JSON.parse(script!.textContent ?? '{}') as {
      '@graph': Array<{ '@type': string; hasDefinedTerm?: Array<{ name: string; url: string }> }>
    }
    const termSet = parsed['@graph'].find((node) => node['@type'] === 'DefinedTermSet')
    expect(termSet).toBeDefined()
    const expectedCount = getAllMetrics().length + getAllConcepts().length
    expect(termSet!.hasDefinedTerm).toHaveLength(expectedCount)
    const names = termSet!.hasDefinedTerm!.map((t) => t.name)
    expect(names).toContain('UV Index')
    expect(names).toContain('CAPE')
    expect(names).toContain('Supercell')
  })
})

describe('CloudAltitudeStack quiz hint behavior', () => {
  it('hides the hint until requested or triggered by a wrong guess, then resets per question', () => {
    render(<CloudAltitudeStack />)

    expect(screen.queryByText(CLOUD_QUIZ_QUESTIONS[0].hint)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show hint' }))
    expect(screen.getByText(CLOUD_QUIZ_QUESTIONS[0].hint)).toBeInTheDocument()

    // Answer question 1 (Cirrus -> High clouds) correctly
    fireEvent.click(screen.getByRole('button', { name: /High clouds/i }))

    // Question 2 (Altocumulus) hint starts hidden again
    expect(screen.getByText('Altocumulus')).toBeInTheDocument()
    expect(screen.queryByText(CLOUD_QUIZ_QUESTIONS[1].hint)).not.toBeInTheDocument()

    // Wrong guess reveals hint in feedback and reveals the card hint
    fireEvent.click(screen.getByRole('button', { name: /Low clouds/i }))
    expect(screen.getByRole('status')).toHaveTextContent(CLOUD_QUIZ_QUESTIONS[1].hint)
  })
})
