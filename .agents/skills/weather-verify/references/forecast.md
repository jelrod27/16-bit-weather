# Forecast and hourly

Follow the [shared loading and cache paths](../../../../planning/architecture/weather-data.md).

- `weather-app.spec.ts` and `home-first-visit.spec.ts` cover home discovery, location permission and usable city search. Try permission denial and manual selection.
- `clear-sky.spec.ts` and `forecast-temperature-policy.spec.ts` cover full conditions, city entry, units, daily detail and retry. Compare displayed highs and lows to the same source interval before and after changing units.
- `hourly-daylight.spec.ts` and `outdoor-planning.spec.ts` check local sunrise, sunset and day boundaries. Follow tomorrow's outing into /hourly and compare city, timestamps and keyboard focus across a clock change.
- `weather-data-reliability.spec.ts` checks saved weather recovery and advancing radar age. Use local account fixtures. Check stale timestamps before retry and fresh data after recovery. Run Jest weather-session-cache and weather-location-query for cache keys or URL changes.

Include [home alerts](warnings.md) for location changes and [journeys](journeys.md) for shared navigation.
