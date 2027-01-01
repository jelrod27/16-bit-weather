# Forecast requests and selected location

Home starts in [useWeatherController](../../hooks/useWeatherController.ts). A city page enters through [useCityWeatherSession](../../hooks/useCityWeatherSession.ts). Both use [useWeatherSession](../../hooks/useWeatherSession.ts) for lookup, search, user units, rate limits and the generation of the active request.

| Symptom | Trace |
| --- | --- |
| Old city after a switch | Compare request generation at selection and completion. Check the visible city and the location persisted for the next visit. |
| Right city, wrong units or hours | Compare coordinates and units in [session cache](../../lib/weather-session-cache.ts), the search key, [persistent preferences](../../lib/user-cache-service.ts) and [expiry policy](../../lib/cache/weather-cache-policy.ts). |
| Different forecast on retry | Follow [weather-current](../../lib/weather/weather-current.ts) into the [Open-Meteo adapter](../../lib/weather/open-meteo-adapter.ts). Compare the request location, source time and forecast interval before comparing formatted values. |
| Different city on return | Follow [journey URLs](../../lib/weather/journey.ts) and compare coordinates across redirects. A display label alone may be ambiguous. |

See [late response lessons](../lessons/api-reliability.md), [forecast checks](../../.agents/skills/weather-verify/references/forecast.md) and [navigation checks](../../.agents/skills/weather-verify/references/journeys.md).
