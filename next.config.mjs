import buildCspHeader from './lib/security/csp.cjs'
import { withSentryConfig } from "@sentry/nextjs/config";

// Fail the production deployment before serving a build with missing security settings.
// Local builds and CI rendering checks use placeholders and never get a runtime bypass.
if (process.env.VERCEL_ENV === 'production') {
  const missing = [
    'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
    'TURNSTILE_SECRET_KEY',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ].filter(name => !process.env[name]?.trim());
  if (missing.length) throw new Error(`Missing production settings: ${missing.join(', ')}`);
}

// Bundle analyzer (only enabled when ANALYZE=true)
// Use dynamic import to avoid ES module issues
let withBundleAnalyzer = (config) => config;
if (process.env.ANALYZE === 'true') {
  const bundleAnalyzer = require('@next/bundle-analyzer');
  withBundleAnalyzer = bundleAnalyzer.default({
    enabled: true,
  });
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Public blog loaders verify content-bound audits at runtime as well as build time.
  outputFileTracingIncludes: {
    '/*': ['./content/newsletter-audits/*.json'],
  },
  // Allow 127.0.0.1 in dev mode (Playwright E2E tests connect via this origin)
  allowedDevOrigins: ['http://127.0.0.1:3000', '127.0.0.1'],

  // Note: ESLint config moved to eslint.config.mjs (Next.js 16+)
  // To ignore during builds, use: ESLINT_NO_DEV_ERRORS=true or run lint separately
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: [],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 60,
  },

  // Fix turbopack root detection with multiple lockfiles
  turbopack: {
    root: process.cwd(),
  },

  // Compression for better performance
  compress: true,


  // Optimize for production
  productionBrowserSourceMaps: false,

  // Add headers for better caching and security.
  // CSP varies only by environment, so public requests can skip middleware.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: buildCspHeader(process.env.NODE_ENV === 'production'),
          },
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          // HSTS - enforce HTTPS
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self)'
          },
        ],
      },
      {
        // Cache hashed Next.js static assets
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Cache images
        source: '/_next/image(.*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Cache fonts
        source: '/fonts/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Cache all static media files (path-to-regexp with regex parameter)
        source: '/:path*.:ext(svg|jpg|jpeg|png|webp|avif|woff|woff2|ttf|ico)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ]
  },

  // Middleware checks key presence. A relative rewrite preserves the original
  // query without sending a second request through the public URL redirects.
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/:name(blog|news)',
          has: [{ type: 'header', key: 'x-archive-view', value: 'query' }],
          destination: '/:name/view/query',
        },
      ],
    }
  },

  // Redirects for old routes (do NOT redirect /sitemap.xml — Next.js serves it from app/sitemap.ts)
  async redirects() {
    return [
      {
        source: '/:name(blog|news)/view/query',
        destination: '/:name',
        permanent: true,
      },
      {
        source: '/learn/glossary',
        destination: '/education/glossary',
        permanent: true,
      },
      {
        source: '/learn',
        destination: '/education',
        permanent: true,
      },
      {
        source: '/situation',
        destination: '/warnings',
        permanent: true,
      },
      {
        source: '/extremes',
        destination: '/education',
        permanent: true,
      },
      {
        // Otherwise /index serves the homepage as a 200 duplicate.
        source: '/index',
        destination: '/',
        permanent: true,
      },
      {
        source: '/',
        has: [{ type: 'host', value: '16bitweather.co' }],
        destination: 'https://www.16bitweather.co/',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: '16bitweather.co' }],
        destination: 'https://www.16bitweather.co/:path*',
        permanent: true,
      },
    ]
  },

  // Experimental features for better performance
  experimental: {
    optimizeCss: false, // CSS optimization disabled - not helping performance
    scrollRestoration: true,
    // Tree-shake heavy icon/chart/map barrel imports into per-symbol chunks.
    optimizePackageImports: ['lucide-react', 'recharts', 'ol'],
  },

  // PERFORMANCE: Enable compiler optimizations
  compiler: {
    // Remove console logs in production (except errors)
    removeConsole: process.env.NODE_ENV === 'production' ? {
      exclude: ['error', 'warn'],
    } : false,
  },

  // PERFORMANCE: Code splitting for large dependencies
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.optimization.splitChunks = {
        ...config.optimization.splitChunks,
        cacheGroups: {
          ...config.optimization.splitChunks?.cacheGroups,
          // Separate OpenLayers into its own chunk (~400KB)
          openlayers: {
            test: /[\\/]node_modules[\\/](ol)[\\/]/,
            name: 'openlayers',
            chunks: 'all',
            priority: 30,
          },
          maplibre: {
            test: /[\\/]node_modules[\\/](maplibre-gl)[\\/]/,
            name: 'maplibre',
            chunks: 'all',
            priority: 28,
          },
          recharts: {
            test: /[\\/]node_modules[\\/](recharts)[\\/]/,
            name: 'recharts',
            chunks: 'all',
            priority: 25,
          },
          // Separate Sentry into its own chunk (~200KB)
          sentry: {
            test: /[\\/]node_modules[\\/](@sentry)[\\/]/,
            name: 'sentry',
            chunks: 'all',
            priority: 20,
          },
        },
      }
    }
    return config
  },
}

export default withBundleAnalyzer(withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options

  org: process.env.SENTRY_ORG || "justin-elrod",
  project: process.env.SENTRY_PROJECT || "javascript-nextjs",

  // Auth token for uploading source maps
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Webpack-specific build options (sentry-cli/webpack plugin).
  // Keep logger tree-shaking in webpack options. Cron routes use explicit
  // authenticated check-ins so semantic processing failures are reported.
  webpack: {
    // Tree-shake Sentry SDK logger statements to reduce bundle size
    // (replaces the deprecated top-level `disableLogger: true`).
    treeshake: {
      removeDebugLogging: true,
    },
  },
}));
