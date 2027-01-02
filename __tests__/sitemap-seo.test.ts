/** @jest-environment node */

describe('Sitemap SEO', () => {
  it('next.config should not redirect /sitemap.xml (breaks Next.js built-in sitemap)', async () => {
    const configModule = await import('../next.config.mjs')
    const nextConfig = configModule.default

    const redirects = typeof nextConfig.redirects === 'function'
      ? await nextConfig.redirects()
      : nextConfig.redirects || []

    const sitemapRedirect = redirects.find(
      (r: { source: string }) => r.source === '/sitemap.xml'
    )
    expect(sitemapRedirect).toBeUndefined()
  })

  it('sitemap should not include URLs that permanently redirect', async () => {
    const configModule = await import('../next.config.mjs')
    const nextConfig = configModule.default

    const redirects = typeof nextConfig.redirects === 'function'
      ? await nextConfig.redirects()
      : nextConfig.redirects || []

    const permanentRedirectSources = redirects
      .filter((r: { permanent: boolean; has?: unknown }) => r.permanent && !r.has)
      .map((r: { source: string }) => r.source)

    const { default: sitemap } = await import('../app/sitemap')
    const entries = await sitemap()
    const sitemapPaths = entries.map((e: { url: string }) => {
      try { return new URL(e.url).pathname } catch { return e.url }
    })

    for (const redirectSource of permanentRedirectSources) {
      expect(sitemapPaths).not.toContain(redirectSource)
    }
  })

  it('dev/utility pages should have noindex metadata', async () => {
    const devPages = [
      { path: '../app/radar-diagnostic/layout', name: 'radar-diagnostic' },
      { path: '../app/gfs-model/layout', name: 'gfs-model' },
      { path: '../app/auth/layout', name: 'auth' },
    ]

    for (const page of devPages) {
      const mod = await import(page.path)
      expect(mod.metadata?.robots?.index).toBe(false)
    }
  })

  it('includes the public education, alert and travel tools', async () => {
    const { default: sitemap } = await import('../app/sitemap')
    const entries = await sitemap()
    const sitemapPaths = entries.map((e: { url: string }) => {
      try { return new URL(e.url).pathname } catch { return e.url }
    })

    expect(sitemapPaths).toContain('/education/glossary')
    expect(sitemapPaths.filter(path => path === '/read-your-sky')).toHaveLength(1)
    expect(sitemapPaths.filter(path => path === '/weather/london')).toHaveLength(1)
    expect(sitemapPaths).toContain('/education/weather-skills')
    expect(sitemapPaths).toContain('/alerts')
    expect(sitemapPaths).toContain('/travel')
    expect(sitemapPaths.filter(path => path === '/travel/turbulence')).toHaveLength(1)
    expect(sitemapPaths).not.toContain('/llms.txt')
  })

  it('sitemap should not include noindex or redirect-only URLs', async () => {
    const { default: sitemap } = await import('../app/sitemap')
    const entries = await sitemap()
    const sitemapPaths = entries.map((e: { url: string }) => {
      try { return new URL(e.url).pathname } catch { return e.url }
    })

    expect(sitemapPaths).not.toContain('/hourly')
    expect(sitemapPaths).not.toContain('/map')
  })

  it('sitemap should include the stargazer hub, the catalog index and every deep-sky object page', async () => {
    const { default: sitemap } = await import('../app/sitemap')
    const { default: catalog } = await import('../data/deep-sky-catalog.json')
    const entries = await sitemap()
    const sitemapPaths = entries.map((e: { url: string }) => {
      try { return new URL(e.url).pathname } catch { return e.url }
    })

    expect(sitemapPaths).toContain('/stargazer')
    expect(sitemapPaths).toContain('/stargazer/objects')
    const objectPaths = sitemapPaths.filter((p) => p.startsWith('/stargazer/objects/'))
    expect(objectPaths).toHaveLength((catalog as Array<{ id: string }>).length)
    expect(objectPaths).toContain('/stargazer/objects/M31')
  })

  it('sitemap should include all shareable education detail guide pages', async () => {
    const {
      FEATURED_DETAIL_SLUGS,
      getAllWeatherSystemSlugs,
      getEducationDetailHref,
    } = await import('@/lib/education/entries')
    const { default: sitemap } = await import('../app/sitemap')
    const entries = await sitemap()
    const sitemapPaths = entries.map((e: { url: string }) => {
      try { return new URL(e.url).pathname } catch { return e.url }
    })

    const expectedPaths = [
      ...getAllWeatherSystemSlugs().map((slug) =>
        getEducationDetailHref('weather-system', slug),
      ),
      ...FEATURED_DETAIL_SLUGS.cloud.map((slug) => getEducationDetailHref('cloud', slug)),
      ...FEATURED_DETAIL_SLUGS.phenomenon.map((slug) => getEducationDetailHref('phenomenon', slug)),
    ]

    expect(expectedPaths.length).toBeGreaterThan(20)
    for (const path of expectedPaths) {
      expect(sitemapPaths).toContain(path)
    }
  })

  it('keeps guide revision dates stable across month boundaries and omits unknown dates', async () => {
    const { default: sitemap } = await import('../app/sitemap')
    jest.useFakeTimers()
    try {
      for (const time of ['2026-12-31T23:59:00Z', '2027-01-01T00:01:00Z']) {
        jest.setSystemTime(new Date(time))
        const entries = await sitemap()
        const dates = new Map(entries.map(entry => [new URL(entry.url).pathname, entry.lastModified]))
        for (const path of ['/stargazer/objects/M31', '/stargazer/objects/NGC104', '/weather',
          '/weather/denver-co', '/weather/london', '/read-your-sky']) {
          expect(dates.get(path)).toEqual('2026-12-25')
        }
        for (const path of ['/weather/boston-ma', '/weather/seattle-wa', '/weather/virginia-beach-va']) {
          expect(dates.get(path)).toEqual('2027-01-01')
        }
        for (const path of ['/', '/radar', '/tropical', '/education/phenomena/haboob']) {
          expect(dates.has(path)).toBe(true)
          expect(dates.get(path)).toBeUndefined()
        }
        expect(dates.get('/space-weather')).toEqual(new Date(time.slice(0, 13) + ':00:00Z'))
      }
    } finally {
      jest.useRealTimers()
    }
  })

  it('keeps editorial dates for reviewed guides and published posts', async () => {
    const { getGuideContent } = await import('@/lib/education/content')
    const { getAllPosts } = await import('@/lib/blog')
    const { default: sitemap } = await import('../app/sitemap')
    const entries = await sitemap()
    const dates = new Map(entries.map(entry => [new URL(entry.url).pathname, entry.lastModified]))
    const cirrus = getGuideContent('cloud', 'cirrus')
    expect(dates.get('/education/cloud-types/cirrus')).toEqual(new Date(cirrus!.reviewed!))
    const [latest] = getAllPosts()
    const date = new Date(latest.updated || latest.date)
    expect(dates.get('/blog')).toEqual(date)
    expect(dates.get('/blog/' + latest.slug)).toEqual(date)
  })
})
