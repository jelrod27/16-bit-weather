# Navigation, travel and seasonal tools

- `travel.spec.ts` checks /travel and links to city climate guides. For advisories also see [aviation](aviation.md).
- `winter.spec.ts` covers /winter. Switch hazards, day and threshold. Inspect legend, accessible controls, selected point and unsupported coverage. Use Jest winter-map-data and winter-local-intervals.
- `public-search-pages.spec.ts` checks indexable HTML, including Bridge Creek and Seattle, and the mobile jump links to the Virginia Beach and Boston answers. Compare canonical URL, title and robots metadata before hydration. Include Jest sitemap-seo for discovery changes.
- `journey-recovery.spec.ts` covers direct hourly search, coordinate-preserving redirects and /tropical image recovery. Break the image and check both retry and the official source link.
- Finish with `weather-ui-journey.spec.ts`. Follow a city through hourly, radar and a lesson, then return. Compare coordinates and display label after each transition. Repeat on a phone and check the navigation menu without a selected place.
