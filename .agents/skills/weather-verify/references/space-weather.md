# Space weather and observing

- `space-weather.spec.ts` checks /space-weather with healthy, missing and fallback data. Verify Kp estimates are labeled and missing feeds cannot suggest quiet conditions.
- `space-weather-accessibility.spec.ts` checks the initial dashboard without JavaScript and narrow layouts. Expand a solar dialog, tab through it, press Escape and verify focus returns.
- `space-weather-rendering.spec.ts` checks server HTML. Compare the initial response to hydrated headings. Include Jest space-weather-status for feed changes.
- `stargazer.spec.ts` and `stargazer-beginner.spec.ts` cover /stargazer location prefill, observing hour and beginner/detail transitions. Inspect requests for ISS passes and launches when opening their tabs. Verify observing context survives the switch.

For production rendering, build first and follow the CI setup for `npm run test:production:space-weather` and `npm run test:production:stargazer`.
