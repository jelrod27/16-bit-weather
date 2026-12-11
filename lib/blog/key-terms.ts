/**
 * Automatic Key Terms extraction linking blog articles back to /education/glossary.
 *
 * Scans article text & tags for curated meteorological concepts and specific
 * measurement phrases so readers get inline plain-language definitions and
 * direct glossary anchors without adding manual frontmatter to older posts.
 */

import { getConceptDefinition } from '@/lib/weather-concepts'
import { getMetricDefinition, type WeatherMetricDefinition } from '@/lib/weather-definitions'
import type { KeyTerm } from '@/lib/blog'

interface TermMatcher {
  id: string
  kind: 'concept' | 'metric'
  pattern: RegExp
}

const TERM_MATCHERS: readonly TermMatcher[] = [
  { id: 'supercell', kind: 'concept', pattern: /\bsupercells?\b/i },
  { id: 'cape', kind: 'concept', pattern: /\bCAPE\b/ },
  { id: 'mesocyclone', kind: 'concept', pattern: /\bmesocyclones?\b/i },
  { id: 'wind-shear', kind: 'concept', pattern: /\bwind\s+shear\b/i },
  { id: 'updraft', kind: 'concept', pattern: /\bupdrafts?\b/i },
  { id: 'dew-point', kind: 'concept', pattern: /\bdew\s+points?\b/i },
  { id: 'pressure', kind: 'metric', pattern: /\bbarometric\s+pressure\b/i },
  { id: 'humidity', kind: 'metric', pattern: /\brelative\s+humidity\b/i },
  { id: 'feels-like', kind: 'metric', pattern: /\b(heat\s+index|wind\s+chill|feels\s+like)\b/i },
  { id: 'uv-index', kind: 'metric', pattern: /\bUV\s+index\b/i },
  { id: 'visibility', kind: 'metric', pattern: /\bvisibility\b/i },
  { id: 'precipitation', kind: 'metric', pattern: /\bprecipitation\b/i },
  { id: 'pollen', kind: 'metric', pattern: /\bpollen\s+count\b/i },
  { id: 'moon-phase', kind: 'metric', pattern: /\bmoon\s+phase\b/i },
]

function resolveEntry(matcher: TermMatcher): WeatherMetricDefinition | undefined {
  return matcher.kind === 'concept'
    ? getConceptDefinition(matcher.id)
    : getMetricDefinition(matcher.id)
}

/**
 * Extract up to `limit` glossary-linked KeyTerm entries present in `content`
 * or `tags`. Returns an empty array when no curated terms appear.
 */
export function extractKeyTermsFromGlossary(
  content: string,
  tags: string[] = [],
  limit = 4,
): KeyTerm[] {
  const corpus = `${tags.join(' ')}\n${content}`
  const terms: KeyTerm[] = []

  for (const matcher of TERM_MATCHERS) {
    if (terms.length >= limit) break
    if (!matcher.pattern.test(corpus)) continue
    const entry = resolveEntry(matcher)
    if (!entry) continue
    terms.push({
      term: entry.name,
      definition: entry.brief,
      href: `/education/glossary#${entry.id}`,
    })
  }

  return terms
}
