# Radar geography

With `NEXT_PUBLIC_RADAR_GLOBE=true`, the light full-page radar blends into a globe below zoom 5. The US overview opens at zoom 4 or wider. Explicit shared zooms are preserved. The globe reuses the validated OpenFreeMap tile URL, supplements low-zoom city labels from the city catalog and falls back to the standard raster background without that URL. Precipitation stays below place names and above land and water. Expand radar view keeps the timeline and frame status. Escape restores the controls.

The full-page map reads the OpenFreeMap planet index once per mount. A shared vector source paints land and roads below the weather and decluttered reference labels above it. The initial CARTO layer stays in place until the first batch of vector tiles loads. A failed request or 12-second startup timeout restores CARTO. Set NEXT_PUBLIC_RADAR_VECTOR_MAP=0 before building to disable the global vector pilot. The widget keeps CARTO.

The map controls switch detailed geography and US counties independently. Share links preserve disabled options, zoom and a separate camera center in latitude,longitude order. The selected location still drives alerts and the pin. Labels and boundaries cannot open the weather inspector.

## Refresh county data

The [2025 Census cartographic file](https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_county_500k.zip) covers 3,235 counties and equivalents. Extract the ZIP to a scratch directory and run the commands below, substituting the scratch paths. Use Node 22 and the repository lockfile. Mapshaper is only needed offline.

```sh
npx --yes mapshaper@0.8.23 /tmp/cb_2025_us_county_500k.shp -filter-fields GEOID,NAMELSAD -simplify dp interval=150m keep-shapes -points inner + name=labels -lines 'where=B != null' 'each=border=A.NAMELSAD + " / " + B.NAMELSAD' target=cb_2025_us_county_500k name=edges -filter-fields border target=edges -o target=edges,labels format=topojson quantization=1000000 /tmp/pairs.json
node scripts/build-radar-counties.mjs /tmp/pairs.json
node scripts/build-radar-county-overview.mjs
```

The generator preserves one interior label per GEOID and writes shared edges once, excluding coastline outlines. The globe and local map share simplified z2 outlines from zoom 3.5 through zoom 7 for the northern and western hemispheres where most US counties lie. Both hide the outlines at world scale. Above zoom 7 the local map uses the indexed z5 tiles with detailed borders and names, including island territories. Treat these simplified boundaries as orientation aids. They do not determine which alerts are in effect. For another vintage, update the output directory, attribution, expected count and tile URL together. Verify the tile index and inspect county equivalents and borders before release.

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

A fresh overview fits the contiguous US and passes a regional coordinate only to the radar manifest. There is no selected place or point weather request. A shared overview carries `overview=us` and a separate camera. Map zoom tops out at 16. OpenFreeMap ends at 14, RainViewer at 7 and paused HRRR at 12. State borders use the same vectors as roads, above the weather fill and below warning outlines. The motorway and trunk stroke is 1.75 CSS pixels, down from 2.5. Map and label settings travel in the URL.

During full-page playback, HRRR uses tiles up to zoom 8. This matches the pixel spacing of RainViewer at zoom 7 and reduces the number of requests per frame. Pause restores forecast detail at the current map zoom. Resume keeps that image in place and preloads the next frame on the playback grid. The basemap, times and forecast product stay the same.

Both maps request only HRRR tiles that overlap the forecast coverage area. The proxy returns a transparent PNG for valid tiles entirely outside that area so older clients can still decode them. Observed radar retains global coverage.

The server requests HRRR run metadata and tiles directly from `iem.weather.im`, the [IEM Cloudflare endpoint](https://mesonet.agron.iastate.edu/onsite/news.phtml?tag=outage). This avoids a separate connection to the university host for its tile redirect. MapLibre's `connect-src` policy allows the tile service path for browser recovery.

For a cold HRRR tile, the proxy starts one recovery attempt after a 1.5-second stall or an earlier connection failure. Either request can supply the image within 9.5 seconds total.

When refreshing a cached HRRR tile, the proxy checks again after 1.5 seconds. If the same tile is still available within its one-hour limit, the proxy returns those bytes. If it expired or was evicted, the refresh keeps its full eight-second deadline. The player still skips delayed frames after three seconds.

If the proxy exhausts its transport attempts and has no usable cached tile, a same-origin browser map request can follow a temporary redirect to [IEM's HRRR tile service](https://mesonet.agron.iastate.edu/GIS/model.phtml). The redirect preserves the product, run, lead time and coordinates. It carries no query string, is never cached and suppresses the page referrer. IEM receives the browser's IP address and tile path. An HTTP rejection from IEM, a rate limit or a RainViewer failure never triggers this fallback. A direct request can finish too late for playback.

Search Sentry Logs for `Radar forecast fallback` to distinguish a cached HRRR run (`cached-run`) from a response with observations alone (`observed-only`). The log records the failure reason, frame count and refresh interval. Locations outside HRRR coverage normally receive observations alone and do not trigger a warning.

A production Chromium fixture at zoom 16 near San Ramon, with the standard background, requested two native precipitation tiles across two observed frames at each viewport. Approximate Chromium heap snapshots were 15.2 MB at 390 × 780 and 17.1 MB at 1200 × 780. These are single browser samples with synthetic imagery, not device memory limits.

The live NWS feed remains authoritative. Map playback narrows that set to the interval from effective time (sent time for legacy records) through the earlier of ends or expires, excluding that final instant. A past frame does not reconstruct canceled warnings. Missing validity suppresses the polygon. Warning Center and Bitwatch continue to use wall time. Day 1 SPC point summaries and WPC use the app’s approximate contiguous-US bounds. Near international borders and coastlines, verify coverage on the linked official map.

### Optional data sources

| Product | Delivery and limits |
| --- | --- |
| Static satellite | [NASA GIBS Blue Marble Next Generation](https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/), global EPSG:3857 JPEG, z8. This is a fixed composite. Credit NASA Earth Observatory and GIBS. |
| Terrain | [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSShadedReliefOnly/MapServer), 3DEP and EROS GMTED2010 shaded relief, z16 maximum. Resolution varies outside the US. Water can be transparent. |
| GOES infrared | [NOAA nowCOAST satellite WMS](https://nowcoast.noaa.gov/geoserver/observations/satellite/ows?SERVICE=WMS&REQUEST=GetCapabilities), GOES East and West ABI Band 14 composite, approximately 2 km and 5-minute cadence. Use the last advertised scan at or before the observed frame, within 10 minutes. |
| Lightning density | [NOAA nowCOAST detection WMS](https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows?SERVICE=WMS&REQUEST=GetCapabilities), 15-minute totals per 8 km cell. Last interval ending at or before the frame within 15 minutes. [NOAA permits public distribution of this derived density product](https://ocean.weather.gov/lightning/lightning_pdd.php). Never redistribute the underlying Vaisala NLDN/GLD360 reports. Density cannot establish the age of an individual flash or prove an area is safe. |
| Lightning flashes | [NOAA GOES-19 GLM](https://www.goes-r.gov/spacesegment/glm.html) total lightning, in a separate five-minute layer. Flash centroids include in-cloud events. Their locations cannot establish where lightning reached the ground. |
| Excessive rainfall | [WPC outlooks](https://www.wpc.ncep.noaa.gov/qpf/excessive_rainfall_outlook_ero.php) use the [daily GeoJSON files](https://www.wpc.ncep.noaa.gov/exper/eromap/geojson/Day1_Latest.geojson) for Days 1–5. Each day is cached for up to five minutes with an uncached retry at expiry. Only a single dated “None Expected” point with category zero indicates no outlined areas. The point is never plotted. Empty or inconsistent responses are unavailable. |

Use the [NASA imagery guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/), [USGS credits](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) and [NOAA disclaimer](https://www.weather.gov/disclaimer) for publication. No keys, private feeds or bulk downloads are required. Retain source credits and provider cache headers. The two observed pilots start off and request EPSG:3857 images directly for the viewport at CSS resolution, without prefetching. Their catalogs refresh every two minutes. Missing scans, unsupported centers and forecast frames hide observations. WMS blank pixels can also mean missing observations. Check the provider legend and timestamps before interpreting a color. At 10,000 single-layer sessions of 12 frames per month with a hypothetical 150 kB per frame, direct imagery transfer is approximately 18 GB per month, excluding pans and retries. There is no application image proxy or persistent image storage for these layers. Public services provide no guaranteed availability.

### Lightning flashes

The independent **Lightning flashes** switch starts off. Credit NOAA GOES-19 GLM. The [open GOES archive](https://registry.opendata.aws/noaa-goes/) provides Level 2 Lightning Cluster Filter Algorithm files without credentials. Use NOAA's [public-use policy](https://www.weather.gov/disclaimer) and retain attribution. This pilot clips the satellite view to 24–50° N, 125–66° W around the contiguous US. Detection efficiency and spatial precision vary, particularly near the limb. A blank map cannot establish safety.

Each five-minute frame uses 15 consecutive 20-second scans plus the two neighboring files. The decoder accepts last-event times up to five seconds before a file starts or one millisecond after it ends. The server caches only flashes inside the pilot box, then selects events after the start and through the end of the frame. Good detections outside the box still count toward scan quality. It checks both UTC hour folders when needed. A new frame waits for the following scan to arrive.

The map shows the most recent point in each 12 CSS pixel grid cell. The count includes all visible flashes, even where points overlap. The API accepts frame times from the preceding three hours and downloads at most three NOAA files at a time. Missing, late or stale scans suppress points. A scan containing only degraded detections marks the interval as partial. Other scans retain their good flashes and the map never reports an empty result for that interval. Forecast playback, disabling the layer and leaving the region stop browser requests. The browser never receives the raw satellite files.

On December 15, 2026 the 15:50 UTC file was listed by 15:50:15, with a creation timestamp two seconds after the scan ended. This single observation is not a delivery guarantee. The original 15:45-15:50 UTC sample transferred 3,293,948 bytes over 15 downloads in 0.63 seconds from the networked runner. Local replay including decode took 72 ms cold and under 1 ms warm. It returned 198 good-quality flashes in the pilot box.

The current reader fetches 17 files per uncached frame. Assuming both neighboring scans match the original mean file size, 10,000 uncached views require about 37.3 GB of upstream reads plus catalogs (3,293,948 ÷ 15 × 17 × 10,000 bytes). At the original sample's 198 points per frame and 40 bytes per point, responses total about 79 MB or less than $0.01 at an illustrative $0.09/GB. Scaling the original replay time by file count gives about 82 ms per cold frame, or about $0.01 for 10,000 frames at $0.05 per CPU-hour, excluding request and hosting fees. The server caches up to 540 decoded scans per instance for three hours without persistent storage. Replaying the December 15 interval with both neighboring files reduced cached flash records from 2,337 to 229 and produced the same 198-point report. The reduction depends on storm locations. Upstream downloads are unchanged.

In two production Chromium runs at 390 × 844, 10,000 synthetic flashes took 33 and 36 ms from response completion to the animation frame following canvas insertion. These viewport tests exercised warning selection, failure recovery and independent controls. They do not measure physical phone performance.

### MRMS comparison and decision

**Keep RainViewer as the production feed.** The US [NOAA MRMS base reflectivity mosaic](https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows?SERVICE=WMS&REQUEST=GetCapabilities) updated more often and transferred fewer bytes in this sample. The WMS catalog took longer to publish a new scan. Its CONUS footprint also leaves international users without radar. Retain the existing coverage mask and missing-frame handling. Never fill gaps with forecast HRRR or silently mix products in one loop.

#### Matched observations on December 15, 2026

[Raw sample](../../scripts/fixtures/mrms-2026-12-15.json) at 15:46:04 UTC. Three observed RainViewer frames at 15:20, 15:30 and 15:40 matched MRMS at 15:19:54, 15:28:11 and 15:39:54 UTC. The offsets were 6, 109 and 6 seconds. No unpaired frames or invalid PNGs in 36 requests. An intentionally removed scan in the replay test leaves an unmatched frame. Never substitute a later scan.

| View at z7 | Tile x/y | Ground m per output pixel at query latitude | Nontransparent pixels at 15:20, RainViewer / MRMS |
| --- | --- | ---: | ---: |
| Central Florida storm, 28, −81 | 35/53 | 540 | 207,275 / 180,726 |
| Dry Oklahoma, 36, −97 | 29/50 | 495 | 0 / 0 |
| Atlantic coverage edge, 37.8, −69 | 39/49 | 483 | 11,395 / 10,505 |

All requests used the same EPSG:3857 tile footprints and 512 × 512 output. RainViewer’s coverage mask marked 140,565 of 262,144 pixels outside coverage offshore, zero in the other two views. Transparency alone cannot distinguish missing observations from dry conditions. These counts describe rendering, not accuracy. The NOAA grid is nominally 1 km. Projection, oversampling, RainViewer smoothing and different thresholds affect what is visible.

| Product | First p50 / p95 ms | Repeat p50 / p95 ms | Mean PNG bytes | Buffered draw p50 / p95 ms | Cadence p50 / p95 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| RainViewer | 116 / 516 | 116 / 187 | 41,972 | 7 / 7 | 600 / 600 (12 gaps) |
| MRMS | 45 / 89 | 11 / 55 | 30,618 | 12 / 13 | 240 / 259 (100 gaps) |

Each latency and draw distribution has nine samples, with nearest-rank percentiles. A new Node process made the first requests and immediately repeated each pair. This measures a cold client and warm repeat, with possible shared upstream cache hits on either pass. One RainViewer first request exceeded 500 ms. Chromium decoded and drew each preloaded PNG through the next animation frame at 500 ms intervals. Neither product missed a draw deadline. This isolates a single tile, excluding network stalls, full map composition and device limits.

For publication delay, successive live catalog reads bracketed the appearance of the 15:44:07 MRMS scan between 15:48:25 and 15:48:45 UTC (258–278 seconds after observation). The 15:50:00 RainViewer frame appeared between 15:50:24 and 15:50:39 (24–39 seconds). These are one observed transition each, including service caches and polling uncertainty. They do not measure internal processing time or guarantee future freshness.

#### Reproduce and price the trial

Run `npx tsx scripts/benchmark-mrms.ts --storm=28,-81 --dry=36,-97 --edge=37.8,-69 --pixels --playback --watch` with Chromium installed. Verify new sites on the current mosaic and [coverage mask](https://tilecache.rainviewer.com/v2/coverage/0/512/7/39/49/0/0_0.png). The collector matches the most recent preceding MRMS scan within five minutes. Live calls stay outside CI.

Use `--pixels` to count each pixel with alpha greater than zero on a fresh 512 × 512 canvas. Match each pair’s timestamps to the first-pass `samples` by site, provider and `valid`. Read `nontransparentPixels` for the two images and `coverage[].outsidePixels` for the site's RainViewer mask. Mask requests run separately from timed radar requests. A missing tile has an error instead of a count. A damaged radar image records `pixelError` while preserving its transfer measurements. The December fixture preserves the original timings but contains no PNGs, so live runs measure current conditions. The optional `--playback` flag times buffered draws and records `null` for an image that fails to decode. The `--watch` flag polls both catalogs once per minute for 12 minutes.

At 100,000 monthly views of 12 one-tile frames with this equal site mix, 1.2 million transfers total 50.37 GB for RainViewer and 36.74 GB for MRMS. At illustrative proxy egress of $0.09/GB, that is $4.53 and $3.31. At 10 ms of processing per request and $0.05 per CPU-hour, proxy compute adds $0.17 each. Keeping all those responses for a month at $0.02/GB would add $1.01 or $0.73. Direct WMS needs no application image storage, raster processing or proxy egress. NOAA handles reprojection, clipping and PNG encoding. More visible tiles or pans scale the totals.

Credit NOAA/NWS nowCOAST and [NOAA/NSSL MRMS](https://www.nssl.noaa.gov/projects/mrms/), follow the [NWS public-use terms](https://www.weather.gov/disclaimer), and use the [NOAA dBZ legend](https://nowcoast.noaa.gov/geoserver/observations/weather_radar/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&FORMAT=image/png&LAYER=conus_base_reflectivity_mosaic). RainViewer palette 2 with smooth and snow enabled uses different colors and precipitation classification. Preserve the linked RainViewer credit and check [personal and educational usage limits](https://www.rainviewer.com/api.html) before expanding traffic. The volume model is hypothetical. Neither service promises availability.
