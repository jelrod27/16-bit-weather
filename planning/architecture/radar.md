# Radar from frame selection to pixels

The [controller](../../hooks/useRadarController.ts) ties the selected place, URL snapshot, frame time and layers to the [map engine](../../hooks/useRadarMapEngine.ts) and [globe](../../hooks/useRadarGlobe.ts). Panning changes the view. Keep the selected place and the camera center separate when sharing or restoring it.

1. [Manifest](../../app/api/radar/manifest/route.ts) reads RainViewer observations. [Metadata](../../app/api/radar/metadata/route.ts) takes coordinates. [HRRR](../../lib/radar/hrrr/index.ts) turns model runs into forecast frames. Check the run, valid time and coverage before investigating pixels.
2. The [tile route](../../app/api/radar/tile/[...path]/route.ts) distinguishes provider paths and checks [tile intersection](../../lib/radar/hrrr/coverage.ts). [Transport recovery](../../lib/radar/hrrr/transport.ts) shares a deadline across attempts. An upstream request may complete after the browser has advanced.
3. [Tile health](../../hooks/useRadarTileHealth.ts) connects the active map source to [client recovery](../../lib/radar/radar-tile-recovery.ts). Compare the current frame and resolution with the failed tile. A geography failure and a precipitation failure have different visible consequences.

For a blank map, compare a tile response with the visible layer and timestamp. See [rendering lessons](../lessons/map-rendering.md) and [radar checks](../../.agents/skills/weather-verify/references/radar.md).
