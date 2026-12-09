import { filterAnalyticsEvent, isAutomatedBrowser } from '@/components/analytics-wrapper'

describe('analytics automated browser filter', () => {
  it('flags WebDriver-controlled browsers', () => {
    expect(isAutomatedBrowser({ webdriver: true, userAgent: 'Mozilla/5.0 Chrome/131.0.0.0' })).toBe(true)
  })

  it('flags explicit HeadlessChrome user agents', () => {
    expect(
      isAutomatedBrowser({
        webdriver: false,
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0.0.0',
      }),
    ).toBe(true)
  })

  it('allows normal desktop and mobile browsers', () => {
    expect(
      isAutomatedBrowser({
        webdriver: false,
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      }),
    ).toBe(false)
  })

  it('drops Vercel Analytics events for automated browsers and keeps real user events', () => {
    const event = { type: 'pageview' as const, url: 'https://www.16bitweather.co/stargazer/objects/M31' }
    expect(filterAnalyticsEvent(event, { webdriver: true, userAgent: 'Chrome/131' })).toBeNull()
    expect(filterAnalyticsEvent(event, { webdriver: false, userAgent: 'Chrome/131' })).toEqual(event)
  })
})
