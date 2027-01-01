# Aviation

Use /aviation and the fixture link /aviation?flight=UA2096. Follow the [aircraft data paths](../../../../planning/architecture/aviation.md).

- `aviation.spec.ts` covers feed selection, public flight number resolution and map details. Compare the selected callsign, aircraft marker, route line and schedule. Switch aircraft before a response returns, then close the panel before camera readiness. Check that late results cannot repopulate the old selection.
- Simulate missing geometry and missing schedules separately. Check route gaps, estimate labels, airport-local times, delayed or early indicators and photo credits. A substitute photo must be labeled. Preserve progress when geometry is absent. Capture visible panel values and the matching fixture response.
- `turbulence-outlook.spec.ts` covers /travel/turbulence. Change location, fail and restore the advisory feed, and verify keyboard controls and phone layout. Missing coverage must remain explicit.

Jest entry points include aviation-selection, aviation-route-recovery, aviation-schedule-refresh, aviation-aircraft-photo and aviation-score-availability. Check the aircraft map and advisory map independently when changing shared basemaps.
