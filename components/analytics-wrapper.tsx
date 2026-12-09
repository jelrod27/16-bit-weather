'use client'

/**
 * PERFORMANCE: Lazy load analytics to reduce initial bundle size
 * Analytics are deferred until after the main content has loaded
 */

import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import type { BeforeSendEvent as AnalyticsBeforeSendEvent } from '@vercel/analytics'
import type { BeforeSendMiddleware } from '@vercel/speed-insights'
import { getPostHogSettings } from '@/lib/posthog'

type SpeedInsightsBeforeSendEvent = Parameters<BeforeSendMiddleware>[0]

const HEADLESS_UA_PATTERN = /HeadlessChrome|PhantomJS/i

/**
 * Detect unambiguous browser-automation signals (WebDriver / HeadlessChrome)
 * so scraper sweeps do not pollute Vercel Analytics, Speed Insights, or PostHog.
 */
export function isAutomatedBrowser(nav: Pick<Navigator, 'webdriver' | 'userAgent'> | undefined = typeof navigator !== 'undefined' ? navigator : undefined): boolean {
  if (!nav) return false
  if (nav.webdriver === true) return true
  return HEADLESS_UA_PATTERN.test(nav.userAgent ?? '')
}

export function filterAnalyticsEvent<T extends AnalyticsBeforeSendEvent | SpeedInsightsBeforeSendEvent>(
  event: T,
  nav?: Pick<Navigator, 'webdriver' | 'userAgent'>,
): T | null {
  return isAutomatedBrowser(nav) ? null : event
}

const Analytics = dynamic(
  () => import('@vercel/analytics/react').then(mod => mod.Analytics),
  { ssr: false }
)

const SpeedInsights = dynamic(
  () => import('@vercel/speed-insights/next').then(mod => mod.SpeedInsights),
  { ssr: false }
)

export default function AnalyticsWrapper() {
  useEffect(() => {
    if (isAutomatedBrowser()) return
    const settings = getPostHogSettings()
    if (!settings) return

    let cancelled = false

    // Load after hydration, and isolate analytics failures from the weather UI.
    void import('posthog-js')
      .then(({ default: posthog }) => {
        if (!cancelled && !posthog.__loaded) {
          posthog.init(settings.token, settings.options)
        }
      })
      .catch(() => {
        // Analytics is optional, including when a browser blocks the SDK.
      })

    return () => { cancelled = true }
  }, [])

  return (
    <>
      <Analytics beforeSend={(event) => filterAnalyticsEvent(event)} />
      <SpeedInsights beforeSend={(event) => filterAnalyticsEvent(event)} />
    </>
  )
}
