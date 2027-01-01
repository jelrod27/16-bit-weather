# API reliability

## Previous readings finish after a city switch

A request for city A can finish after selection moves to B. Guard asynchronous completion with the active generation before applying its result. Exercise both completion orders and check the selected city. The regression is in [useWeatherSession.city](../../__tests__/useWeatherSession.city.test.tsx), introduced in [#810](https://github.com/jelrod27/16-bit-weather/pull/810).

The same ordering problem appears in [aircraft schedules](../../__tests__/aviation-schedule-refresh.test.tsx). A changed ETA within the same leg can reuse the schedule. A new leg requires a fresh comparison. Test a late reply from the previous selection explicitly.
