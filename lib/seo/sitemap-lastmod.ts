// Last substantive guide revisions (#811). Update each date only when the
// corresponding public content changes. Omit lastmod for undated pages.
export const GUIDE_REVISIONS = {
  cityClimate: '2026-12-25', // Monthly temperature comparisons and London
  deepSky: '2026-12-25', // Transit heights by observing latitude
  readYourSky: '2026-12-25', // Public cloud cover explainer
} as const

export function startOfUtcHour(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours()),
  )
}
