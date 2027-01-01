# Warning Center and home alerts

- `warnings.spec.ts` opens /warnings. Set a pin with a covering polygon and a nearby warning. Check local lanes, phone map bounds, polygon selection, radar handoff and return filters. Compare event identifiers and geometry across the journey. Inspect retained data labels when national coverage degrades.
- `home-alerts.spec.ts` starts at the forecast. Confirm watches and advisories survive without an urgent warning. Open all alerts using a point without a geocodable label and compare the actual coordinates.
- For /severe changes, exercise its affected view directly. The Warning Center checks cannot establish that a different route rendered. Compare warning detail loading, failed refresh and an authoritative empty response. A source outage must remain distinguishable from no active warnings.

Start with Jest warnings-desk-coverage, warning-segments, warning-detail-recovery and warnings-alert-map. For changes to delivery or matching also read [Bitwatch](bitwatch.md). For news banners see [news integrity](news.md).
