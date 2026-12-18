/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { config } from '@/middleware'

describe('middleware coverage', () => {
  it.each([
    '/auth', '/auth/login', '/auth/signup', '/settings', '/settings/account',
    '/profile', '/profile/settings', '/saved-locations', '/weather/new-york',
    '/alerts/manage?token=dummy', '/alerts/verify',
  ])('retains redirects and privacy checks on %s', url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
  })

  it.each([
    '/', '/blog?page=2', '/blog/post', '/news', '/education', '/stargazer',
    '/auth/callback', '/weather', '/api/weather/wis', '/sitemap.xml',
  ])('skips %s', url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
  })
})
