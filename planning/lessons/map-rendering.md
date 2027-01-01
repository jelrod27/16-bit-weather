# Map rendering

## An empty frame can mean two things

A transparent radar image can be a valid dry reading. A failed request needs visible recovery. Substituting a transparent tile on failure would hide the outage. Preserve the distinction through [the server route tests](../../__tests__/radar-tile-route.test.ts) and [browser rendering tests](../../tests/e2e/radar-tile-rendering.spec.ts).

When diagnosing a stall, record the provider, request status, frame timestamp and whether an image actually rendered. Verify recovery while paused and during playback. [#856](https://github.com/jelrod27/16-bit-weather/pull/856) changed both upstream routing and browser recovery. Checking only the server misses the second failure mode.
