# Radar geography

The full-page map reads the OpenFreeMap planet index once per mount. A shared vector source paints land and roads below the weather and decluttered reference labels above it. The initial CARTO layer stays in place until the first batch of vector tiles loads. A failed request or 12-second startup timeout restores CARTO. Set NEXT_PUBLIC_RADAR_VECTOR_MAP=0 before building to disable the global vector pilot. The widget keeps CARTO.

The map controls switch detailed geography and US counties independently. Share links preserve disabled options, zoom and a separate camera center in latitude,longitude order. The selected location still drives alerts and the pin. Labels and boundaries cannot open the weather inspector.

## Refresh county data

The [2025 Census cartographic file](https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_county_500k.zip) covers 3,235 counties and equivalents. Extract the ZIP to a scratch directory and run the commands below, substituting the scratch paths. Use Node 22 and the repository lockfile. Mapshaper is only needed offline.

```sh
npx --yes mapshaper@0.8.23 /tmp/cb_2025_us_county_500k.shp -filter-fields GEOID,NAMELSAD -simplify dp interval=150m keep-shapes -points inner + name=labels -lines 'where=B != null' 'each=border=A.NAMELSAD + " / " + B.NAMELSAD' target=cb_2025_us_county_500k name=edges -filter-fields border target=edges -o target=edges,labels format=topojson quantization=1000000 /tmp/pairs.json
node scripts/build-radar-counties.mjs /tmp/pairs.json
```

The generator preserves one interior label per GEOID and writes shared edges once, excluding coastline outlines. The client requests only indexed z5 vector tiles above map zoom 7. Treat these simplified boundaries as orientation aids. They do not determine which alerts are in effect. For another vintage, update the output directory, attribution, expected count and tile URL together. Verify the tile index and inspect county equivalents and borders before release.

[OpenFreeMap attribution](https://openfreemap.org/quick_start/) and [OpenMapTiles schema](https://openmaptiles.org/docs/schema/).

## Radar resolution and playback benchmark

Run the collector with Node 22. Use a new filename outside the repository for each capture. It pairs the latest RainViewer observation with the archived Iowa Environmental Mesonet (IEM) N0Q mosaic of the same nominal UTC time. If the archive has not yet published the frame, retry later. The optional capture sends one JSON document to standard output and logs measurements to standard error. Reuse the file for offline comparisons.

```sh
node scripts/benchmark-radar.mjs --capture > /tmp/radar-samples.json
RADAR_SAMPLE_FILE=/tmp/radar-samples.json npx playwright test tests/e2e/radar-geography.spec.ts --project=chromium --workers=1
```

The regular browser test uses a generated vector tile and opaque blue imagery. With samples enabled, four extra tests render a fixed storm over Seattle and a dry scene around San Ramon. The playback test reuses the fixed image for successive frame requests to isolate basemap traffic. The test fixture clock and metadata are synthetic.

### Observations at 2026-12-14 00:10 UTC

| Location | RainViewer z7, 512 px | IEM N0Q, east-west by north-south |
| --- | --- | --- |
| Seattle | 412 m by 412 m | 375 m by 557 m |
| San Ramon | 483 m by 483 m | 440 m by 557 m |

These figures describe delivered grid spacing. Actual observation quality also depends on radar range, beam height, compositing and resampling. The [IEM mosaic](https://mesonet.agron.iastate.edu/docs/nexrad_composites/) uses a [0.005 degree grid](https://mesonet.agron.iastate.edu/archive/data/2026/12/14/GIS/uscomp/n0q_202612140010.wld). Its full 12,200 by 5,400 PNG was 7,274,325 bytes. One [RainViewer](https://www.rainviewer.com/api/weather-maps-api.html) tile was 107,355 bytes for Seattle and 1,329 bytes for San Ramon. These cover different areas. A tiled IEM delivery path would need its own bandwidth measurements.

Keep the global observed feed. The candidate improves east-west sample spacing by about 9% here, with coarser north-south spacing and limited geographic coverage. It also needs a separate legend, consistent timestamps, missing-data handling and usage review. The HRRR forecast layer remains separate. Increasing the view zoom above 12 would only magnify existing weather pixels.

### Local Chromium results

| Scene | Viewport | Initial load | Reload | Vector map requests on reload | County tiles | Additional geography requests during playback |
| --- | --- | --- | --- | --- | --- | --- |
| Seattle | 960 × 650 | 1,465 ms | 1,338 ms | 12 | 1 | 0 |
| Seattle | 390 × 844 | 1,489 ms | 1,369 ms | 6 | 1 | 0 |
| San Ramon | 960 × 650 | 1,452 ms | 1,316 ms | 12 | 1 | 0 |
| San Ramon | 390 × 844 | 1,379 ms | 1,320 ms | 6 | 1 | 0 |

Each timing is one local development run from navigation to visible map, county and precipitation canvases. Playwright intercepts tile requests, so reload does not measure a normal browser cache. No duplicate vector requests occurred within a single measured load. These checks establish layering and request reuse. For production latency, compare repeated cold and warm loads against the standard map on real devices and networks.
