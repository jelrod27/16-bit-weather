# Aircraft selection, route and clocks

[LiveAircraftMap](../../components/aviation/LiveAircraftMap.tsx) uses MapLibre and [polls](../../hooks/useLiveAircraftPoll.ts) for aircraft. Track the selected aircraft ID through feed refreshes. A public flight number can require callsign resolution before matching the feed. The turbulence view uses OpenLayers and a separate advisory source.

The [timing endpoint](../../app/api/aviation/aircraft/timing/route.ts) validates the callsign and gets a privacy-checked plan from [FreeFlightMap](../../lib/services/freeflightmap.ts). No current plan yields a private, uncached null response. A current plan can support three independent displays.

| Display | Data and failure boundary |
| --- | --- |
| Flight clocks | Resolve each endpoint and its [airport time zone](../../lib/aviation/airport-time-zones.ts). An ambiguous three-letter identifier needs resolution before inferring a zone. |
| Filed path | With filed=1, [resolve fixes](../../lib/services/filed-route.ts) for the map. Missing geometry can coexist with valid timestamps. Keep estimates and unresolved segments labeled. |
| Schedule comparison | With schedule=1, [look up the public timetable](../../lib/services/airline-schedule.ts). Only this timetable is shared across lookups. Keep private plans and live estimates outside that cache. |

For a mismatched flight, compare the selected leg with the response that updated the panel. [Schedule refresh tests](../../__tests__/aviation-schedule-refresh.test.tsx) cover late responses and leg changes. See [aviation checks](../../.agents/skills/weather-verify/references/aviation.md).
