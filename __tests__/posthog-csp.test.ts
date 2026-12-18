/** @jest-environment node */
import buildCspHeader from '@/lib/security/csp.cjs'

describe('PostHog content security policy', () => {
  it('allows regional ingestion while retaining the existing script restrictions', () => {
    const directives = buildCspHeader(true).split('; ')
    const connections = directives.find(directive => directive.startsWith('connect-src '))!
    expect(connections).toContain('https://us.i.posthog.com')
    expect(connections).toContain('https://eu.i.posthog.com')
    expect(directives).toContain("object-src 'none'")
    expect(directives.find(directive => directive.startsWith('script-src '))).not.toContain('posthog.com')
  })
})
