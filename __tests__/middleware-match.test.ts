/** @jest-environment node */
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { NextRequest } from 'next/server'
import { config, middleware } from '@/middleware'

describe('middleware coverage', () => {
  it.each([
    '/auth', '/auth/login', '/auth/signup', '/settings', '/settings/account',
    '/profile', '/profile/settings', '/saved-locations', '/weather/new-york',
    '/alerts/manage?token=dummy', '/alerts/verify',
  ])('retains redirects and privacy checks on %s', url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
  })

  it.each([
    '/', '/blog/post', '/blog/rss.xml', '/blog/view/query', '/news/view/query',
    '/education', '/stargazer',
    '/auth/callback', '/weather', '/api/weather/wis', '/sitemap.xml',
  ])('skips %s', url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
  })
})

describe('public index routing', () => {
  it.each([
    '/blog', '/blog?utm_source=test', '/blog?section=local',
    '/news', '/news?utm_campaign=test', '/news?page=2',
  ])('keeps %s on its static page', async url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
    const request = new NextRequest(new URL(url, 'https://example.com'), {
      headers: { 'x-archive-view': 'query' },
    })
    const response = await middleware(request)
    expect(response.headers.get('x-middleware-request-x-archive-view')).toBe('index')
  })

  it.each([
    '/blog?page=', '/blog?page', '/blog?q=storm%0Awarning',
    '/blog?category=weather', '/blog?tag=rain', '/blog?cadence=weekly',
    '/blog?page=2&page=&utm_source=test',
    '/news?category=', '/news?q=storm%0Awarning', '/news?section=local', '/news?offset=5',
  ])('selects the view parser for %s', async url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
    const request = new NextRequest(new URL(url, 'https://example.com'), {
      headers: { 'x-archive-view': 'index' },
    })
    const response = await middleware(request)
    expect(response.headers.get('x-middleware-request-x-archive-view')).toBe('query')
  })
})
