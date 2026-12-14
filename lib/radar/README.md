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
