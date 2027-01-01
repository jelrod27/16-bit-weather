/**
 * Build a Content-Security-Policy for all routes.
 *
 * `'unsafe-inline'` is required in `script-src` because most pages are
 * statically rendered (SSG) for SEO/perf — Next.js can't inject per-request
 * nonces into pre-baked HTML, so a nonce-only policy blocks every inline
 * hydration script and the app never boots. Non-prod additionally allows
 * `'unsafe-eval'` for dev tooling.
 */
function buildCspHeader(isProd) {
  const scriptSrc = isProd
    ? `script-src 'self' 'unsafe-inline' https://vercel.live https://vercel.com https://va.vercel-scripts.com https://challenges.cloudflare.com`
    : `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://vercel.live https://vercel.com https://va.vercel-scripts.com https://challenges.cloudflare.com`

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: https: blob:",
    // IP-based geolocation fallback (lib/location-service.ts) calls these
    // directly from the client when the user blocks or denies navigator
    // geolocation. Without the allowlist the weather widget's loading
    // skeleton never resolves.
    // Aviation LiveAircraftMap: Carto Voyager basemap tiles + OpenFreeMap glyphs.
    // Radar OpenLayers also uses basemaps.cartocdn.com (img-src already allows https:).
    // PostHog uses bundled code only; remote extensions and flags are disabled.
    // MapLibre follows the radar proxy's transport fallback with a CORS fetch.
    "connect-src 'self' https://pollen.googleapis.com https://www.google.com https://*.supabase.co https://*.sentry.io https://vitals.vercel-insights.com https://us.i.posthog.com https://eu.i.posthog.com https://mesonet.agron.iastate.edu https://iem.weather.im/cache/tile.py/1.0.0/ https://tile.openstreetmap.org https://*.basemaps.cartocdn.com https://tiles.openfreemap.org https://vercel.live https://vercel.com https://ipapi.co https://ipinfo.io",
    "worker-src 'self' blob:",
    "frame-src 'self' https://vercel.live https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(isProd ? ['upgrade-insecure-requests'] : []),
  ].join('; ')
}

module.exports = buildCspHeader
