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

Keep the global observed feed. The candidate improves east-west sample spacing by about 9% here, with coarser north-south spacing and limited geographic coverage. It also needs a separate legend, consistent timestamps, missing-data handling and usage review. The HRRR forecast layer remains separate. Zoom above 12 magnifies weather pixels while the underlying geography continues to show more detail.

### Local Chromium results

| Scene | Viewport | Initial load | Reload | Vector map requests on reload | County tiles | Additional geography requests during playback |
| --- | --- | --- | --- | --- | --- | --- |
| Seattle | 960 × 650 | 1,465 ms | 1,338 ms | 12 | 1 | 0 |
| Seattle | 390 × 844 | 1,489 ms | 1,369 ms | 6 | 1 | 0 |
| San Ramon | 960 × 650 | 1,452 ms | 1,316 ms | 12 | 1 | 0 |
| San Ramon | 390 × 844 | 1,379 ms | 1,320 ms | 6 | 1 | 0 |

Each timing is one local development run from navigation to visible map, county and precipitation canvases. Playwright intercepts tile requests, so reload does not measure a normal browser cache. No duplicate vector requests occurred within a single measured load. These checks establish layering and request reuse. For production latency, compare repeated cold and warm loads against the standard map on real devices and networks.

## Radar V3 map and time conventions

A fresh overview fits the contiguous US and passes a regional coordinate only to the radar manifest. There is no selected place or point weather request. A shared overview carries `overview=us` and a separate camera. Map zoom tops out at 16. OpenFreeMap ends at 14, RainViewer at 7 and HRRR at 12. State borders use the same vectors as roads, above the weather fill and below warning outlines. The motorway and trunk stroke is 1.75 CSS pixels, down from 2.5. Map and label settings travel in the URL.

A production Chromium fixture at zoom 16 near San Ramon, with the standard background, requested two native precipitation tiles across two observed frames at each viewport. Approximate Chromium heap snapshots were 15.2 MB at 390 × 780 and 17.1 MB at 1200 × 780. These are single browser samples with synthetic imagery, not device memory limits.

The live NWS feed remains authoritative. Map playback narrows that set to the interval from effective time (sent time for legacy records) through the earlier of ends or expires, excluding that final instant. A past frame does not reconstruct canceled warnings. Missing validity suppresses the polygon. Warning Center and Bitwatch continue to use wall time. Day 1 SPC point summaries and WPC use the app’s approximate contiguous-US bounds. Near international borders and coastlines, verify coverage on the linked official map.

### Optional data sources

| Product | Delivery and limits |
| --- | --- |
| Static satellite | [NASA GIBS Blue Marble Next Generation](https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/), global EPSG:3857 JPEG, z8. This is a fixed composite. Credit NASA Earth Observatory and GIBS. |
| Terrain | [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSShadedReliefOnly/MapServer), 3DEP and EROS GMTED2010 shaded relief, z16 maximum. Resolution varies outside the US. Water can be transparent. |
| GOES infrared | [NOAA nowCOAST satellite WMS](https://nowcoast.noaa.gov/geoserver/observations/satellite/ows?SERVICE=WMS&REQUEST=GetCapabilities), GOES East and West ABI Band 14 composite, approximately 2 km and 5-minute cadence. Use the last advertised scan at or before the observed frame, within 10 minutes. |
| Lightning | [NOAA nowCOAST detection WMS](https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows?SERVICE=WMS&REQUEST=GetCapabilities), 15-minute totals per 8 km cell. Last interval ending at or before the frame within 15 minutes. [NOAA permits public distribution of this derived density product](https://ocean.weather.gov/lightning/lightning_pdd.php). Never redistribute the underlying Vaisala NLDN/GLD360 reports. GLM flash files would need a separate ingestion pipeline. Density cannot establish the age of an individual flash or prove an area is safe. |
| Excessive rainfall | [WPC outlooks](https://www.wpc.ncep.noaa.gov/qpf/excessive_rainfall_outlook_ero.php) use the [daily GeoJSON files](https://www.wpc.ncep.noaa.gov/exper/eromap/geojson/Day1_Latest.geojson) for Days 1–5. Each day is cached for up to five minutes with an uncached retry at expiry. Only a single dated “None Expected” point with category zero indicates no outlined areas. The point is never plotted. Empty or inconsistent responses are unavailable. |

Use the [NASA imagery guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/), [USGS credits](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) and [NOAA disclaimer](https://www.weather.gov/disclaimer) for publication. No keys, private feeds or bulk downloads are required. Retain source credits and provider cache headers. The two observed pilots start off and request EPSG:3857 images directly for the viewport at CSS resolution, without prefetching. Their catalogs refresh every two minutes. Missing scans, unsupported centers and forecast frames hide observations. WMS blank pixels can also mean missing observations. Check the provider legend and timestamps before interpreting a color. At 10,000 single-layer sessions of 12 frames per month with a hypothetical 150 kB per frame, direct imagery transfer is approximately 18 GB per month, excluding pans and retries. There is no application image proxy or persistent image storage for these layers. Public services provide no guaranteed availability.

### MRMS comparison and decision

Keep RainViewer as the global production source. [NOAA MRMS via nowCOAST](https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows?SERVICE=WMS&REQUEST=GetCapabilities) provides a CONUS base reflectivity mosaic in dBZ at a nominal 1 km. It has a different legend and coverage from the [RainViewer composite](https://www.rainviewer.com/api/weather-maps-api.html). The WMS server handles projection and rasterization. More output pixels do not establish improved observation quality. Continue to distinguish missing radar coverage from dry areas, and keep HRRR separate.

The CONUS catalog sampled from 2026-12-14 18:04:04 to 2026-12-15 00:20:08 UTC contained 95 frames. The 94 intervals had a median of 241 seconds, 95th percentile of 257 seconds and a maximum of 269 seconds. The available RainViewer catalog covered 2026-12-10 04:00–06:00 UTC with 13 observations at 600-second intervals. The catalogs did not overlap. The cadence advantage alone is insufficient evidence to change feeds.

Run `npx tsx scripts/benchmark-mrms.ts --storm=35.47,-97.52 --dry=37.78,-121.98 --edge=48.9,-106.7` with locations verified against the current mosaic. The example coordinates are starting points only. The collector pairs the last three observed frames with a preceding MRMS scan within five minutes. It requests the same Web Mercator extent and 512 × 512 pixels, records offsets, failed requests and first/repeat latency, and estimates transfer at 100,000 views of 12 one-tile frames. Repeat latency does not guarantee a cache hit. At 100 kB per tile that scenario transfers 120 GB. A hypothetical proxy at $0.09/GB would cost $10.80 in egress before cache savings and compute. Direct WMS requires no local tile storage or raster processing.

Matched storm, dry and coverage-edge image latency, first publication delay, bytes and rendered playback smoothness still require a networked run. The local runner could not resolve the upstream hosts. Before any production change, repeat the capture, check missing and transparent tiles visually, compare full playback on real devices and verify the requested traffic volume with the providers.
