# Radar

Start at /radar, a shared view and a warning deep link. Test desktop and a narrow phone viewport. See the [provider and drawing paths](../../../../planning/architecture/radar.md).

- `radar.spec.ts` checks interaction and transport. Switch observations to forecast and back, verify the selected time and inspect tile requests for coverage and retries. Pair with Jest radar-hrrr and radar-tile-route.
- `radar-tile-rendering.spec.ts` checks rendered pixels. Pause a frame, fail a tile, then recover. Check that partial failures remain visible and a successfully loaded transparent tile means dry. Compare frame time and pixel evidence, since HTTP success alone cannot prove rendering. Pair with radar-tile-recovery.
- `radar-globe.spec.ts` requires NEXT_PUBLIC_RADAR_GLOBE=true on the app and test process. Zoom between maps while playing, inspect pin and overlays, then exercise WebGL loss. Verify classic controls work after fallback.
- `radar-geography.spec.ts` covers labels, measurement and raster fallback. Its sample cases require RADAR_SAMPLE_FILE. Report them separately when unavailable.
- `radar-products.spec.ts` checks time-bounded warnings, observations and lightning. Scrub before issuance and across missing frames. Check that stale overlays disappear without losing the selected place.

For navigation include [warnings](warnings.md) and the [return journey](journeys.md). For age changes include [forecast reliability](forecast.md).
