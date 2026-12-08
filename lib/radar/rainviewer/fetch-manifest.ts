import { createTtlCache } from '@/lib/cache/ttl-cache'
import { RAINVIEWER_MANIFEST_URL } from '@/lib/radar/rainviewer/constants'
import { normalizeRainViewerManifest } from '@/lib/radar/rainviewer/normalize-manifest'
import type { RainViewerManifest } from '@/lib/radar/rainviewer/types'

const MANIFEST_TIMEOUT_MS = 8000
const MANIFEST_CACHE_TTL_MS = 120_000
const MANIFEST_CACHE_KEY = 'rainviewer-manifest'

// Strict 2-minute TTL with no stale window so quiet periods (e.g. overnight)
// never serve hours-old radar frames via Next.js stale-while-revalidate.
const manifestCache = createTtlCache<RainViewerManifest>({
  ttlMs: MANIFEST_CACHE_TTL_MS,
  staleMs: 0,
  maxEntries: 1,
  now: () => Date.now(),
})

async function requestRainViewerManifest(fetchImpl: typeof fetch): Promise<RainViewerManifest> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), MANIFEST_TIMEOUT_MS)

  try {
    const response = await fetchImpl(RAINVIEWER_MANIFEST_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })

    if (!response.ok) {
      throw new Error(`RainViewer manifest request failed: ${response.status}`)
    }

    const payload = await response.json()
    return normalizeRainViewerManifest(payload)
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchRainViewerManifest(
  fetchImpl?: typeof fetch,
): Promise<RainViewerManifest> {
  if (fetchImpl) {
    return requestRainViewerManifest(fetchImpl)
  }

  return manifestCache.load(MANIFEST_CACHE_KEY, () => requestRainViewerManifest(fetch))
}

export function clearRainViewerManifestCache(): void {
  manifestCache.clear()
}
