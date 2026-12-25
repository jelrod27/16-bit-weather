import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isPlaywrightTestModeRequest } from '@/lib/playwright-test-mode'
import {
  AUTH_SESSION_LOOKUP_TIMEOUT_MS,
  needsAuthSessionLookup,
  resolveAuthenticatedAuthRouteRedirect,
} from '@/lib/auth/middleware-redirects'
import { supabaseTimedFetch } from '@/lib/supabase/timed-fetch'
import { cityData } from '@/lib/cities'
import { slugToSearchTerm } from '@/lib/city-slug'
import { featuredCityLocation } from '@/lib/geocoding/featured-cities'
import { cityLookupPath, parseLocationInput } from '@/lib/weather/weather-geocoding'
import { resolveCitySlugAlias } from '@/lib/seo/city-page-seo'
import type { User } from '@supabase/supabase-js'

const viewKeys = {
  '/blog': ['category', 'tag', 'cadence', 'q', 'page'],
  '/news': ['category', 'q', 'section', 'offset'],
} as const

async function getVerifiedUserOrNull(
  supabase: ReturnType<typeof createServerClient>,
): Promise<User | null> {
  try {
    const timedOut = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), AUTH_SESSION_LOOKUP_TIMEOUT_MS)
    })
    const lookup = supabase.auth.getUser().then(
      (result: { data: { user: User | null } }) => result.data.user,
      () => null,
    )
    return await Promise.race([lookup, timedOut])
  } catch (error) {
    console.error('[middleware] auth lookup failed', error)
    return null
  }
}

export async function middleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  // Next's query matcher skips empty values. Select the view by key presence
  // and overwrite any client-supplied routing hint before the beforeFiles rewrite.
  const { pathname, searchParams } = request.nextUrl
  if (pathname === '/blog' || pathname === '/news') {
    const hasViewState = viewKeys[pathname].some(key => searchParams.has(key))
    requestHeaders.set('x-archive-view', hasViewState ? 'query' : 'index')
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  if (/^\/alerts\/(?:manage|verify)\/?$/.test(request.nextUrl.pathname)) {
    response.headers.set('Referrer-Policy', 'no-referrer')
  }

  // Normalize aliases before static page rendering. Reading searchParams in
  // an on-demand static city page causes DYNAMIC_SERVER_USAGE in production.
  const cityMatch = /^\/weather\/([^/]+)$/.exec(request.nextUrl.pathname)
  if (cityMatch) {
    const slug = cityMatch[1]
    const lowerSlug = slug.toLowerCase()
    const canonicalSlug = slug !== lowerSlug && cityData[lowerSlug]
      ? lowerSlug : resolveCitySlugAlias(lowerSlug, Object.keys(cityData))
    if (canonicalSlug) {
      const destination = request.nextUrl.clone()
      destination.pathname = `/weather/${canonicalSlug}`
      return NextResponse.redirect(destination, 308)
    }
    // Overlap uncatalogued city lookup with hydration, without preloading
    // a different place for shared pins or consuming quota for link previews.
    if (!cityData[slug] && !featuredCityLocation(slug) && !searchParams.has('location') && request.method === 'GET'
      && requestHeaders.get('sec-fetch-dest') === 'document' && !requestHeaders.has('rsc')
      && /^[a-z-]{2,100}$/i.test(slug)) {
      const place = parseLocationInput(slugToSearchTerm(slug))
      if (place.type !== 'zip') {
        response.headers.append('Link', `<${cityLookupPath(place)}>; rel=preload; as=fetch; crossorigin=anonymous`)
      }
    }
  }

  // Legacy URL — redirect before Playwright test-mode bypass so E2E and prod behave the same
  if (request.nextUrl.pathname.startsWith('/settings')) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // TEST MODE: Skip auth checks during E2E (same rules as API routes — see lib/playwright-test-mode.ts)

  if (isPlaywrightTestModeRequest(request)) {
    return response
  }

  // City aliases and guest capability links need no session. A failing/retrying
  // supabase.auth.getUser() on every navigation 504'd production: Vercel
  // kills Edge middleware that does not respond within 25s.
  if (!needsAuthSessionLookup(request.nextUrl.pathname)) {
    return response
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: supabaseTimedFetch },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options)
            const existingCookies = requestHeaders.get('cookie')
            const newCookieValue = `${name}=${value}`
            requestHeaders.set(
              'cookie',
              existingCookies ? `${existingCookies}; ${newCookieValue}` : newCookieValue
            )
          })
        },
      },
    }
  )

  const user = await getVerifiedUserOrNull(supabase)

  const isProtectedRoute =
    request.nextUrl.pathname.startsWith('/profile') ||
    request.nextUrl.pathname.startsWith('/saved-locations')

  if (isProtectedRoute && !user) {
    const redirectUrl = new URL('/auth', request.url)
    redirectUrl.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(redirectUrl)
  }

  // Exact match for the unified /auth page; prefix match for the legacy
  // login/signup aliases. Deliberately NOT a bare startsWith('/auth') —
  // that would swallow /auth/callback, /auth/signout, /auth/reset-password,
  // and /auth/update-password.
  const authRoutes = ['/auth/login', '/auth/signup']
  const isAuthRoute =
    request.nextUrl.pathname === '/auth' ||
    authRoutes.some((route) => request.nextUrl.pathname.startsWith(route))

  // Auth-route redirect is UX (skip login when already signed in), not an
  // authorization gate. Destination is allowlisted via validateRedirectPath.
  // codeql[js/user-controlled-bypass]: pathname selects auth UX routes only; redirect target is allowlisted
  if (isAuthRoute && user) {
    const next = resolveAuthenticatedAuthRouteRedirect(request.nextUrl.searchParams.get('next'))
    return NextResponse.redirect(new URL(next, request.url))
  }

  return response
}

export const config = {
  // Static literals are required for Next's build-time matcher analysis.
  matcher: [
    '/blog',
    '/news',
    '/weather/:slug',
    '/settings/:path*',
    '/alerts/manage',
    '/alerts/verify',
    '/profile/:path*',
    '/saved-locations/:path*',
    '/auth',
    '/auth/login/:path*',
    '/auth/signup/:path*',
  ],
}
