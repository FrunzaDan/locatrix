# Web: map, overlays, tiles, basemap

## What it is

The MapLibre choropleth map, its levels, basemap, tiled boundaries, overlays and map attribution.

## How it works

- Level roles (`utils/map-levels.ts`, ADR-0035): the two finest boundary levels are the drill-down pair (`coarse`,
  `fine`); coarser ones are `extra` (development regions), listed and mapped where a dataset has values, never drilled.
  `defaultMapLevel()`: the pair's coarse level if the dataset has it, else its first extra level, else the fine one.
  Explore (toggle per level, disabled without data), God's Eye (fill, county outlines over a region fill), dashboard
  rankings and the correlation default use it. Test fixture: `testing/other-levels.ts` `AreasProvincesParishes`.
- Map (`lx-choropleth-map`, MapLibre 6): worker from `vendor/maplibre/` (`setWorkerUrl`), feature-state recolouring,
  a notice without WebGL2. Levels from `levels[].hasBoundaries`; never hard-code `'nuts3'`/`'lau'`.
- Basemap (ADR-0019): `APP_CONFIG.basemaps[].sources` in order (`pmtiles` self-hosted folder `baseUrl`, then a `style`
  URL); `BasemapService.styleOf()` checks each once and the page passes `[basemapStyle]` (null = boundaries only) to the
  map. Style from `@protomaps/basemaps` in `utils/basemap-style.ts` (3D buildings, credits). Host change = `baseUrl`.
- Tiled overlays (`info.tiles`, ADR-0016): drawn from `pmtiles://` (protocol registered with the worker), GeoJSON never
  fetched; `MapFeatureLayer.data` is a collection or `{url, layer}`; tile errors → `featureLayerFailed` → "could not be loaded".
- `style.ordered` (ADR-0022, the population grid): ordered classes on `SEQUENTIAL_ORANGE` (neutral, no icon) and
  `MapFeatureLayer.solid` (75 % opacity, no outlines, no fill antialiasing, so adjacent cells show no seams).
- Tiled boundaries (`country.boundaryTiles[level]`, ADR-0016 amendment; UATs today): the map's `boundaries` / `MapOverlay`
  take a collection or `{url, layer, ids}` (`isTiled`); feature-state uses `sourceLayer`. Places are framed from
  `bounds-<level>.json` (`GeographyStore.bounds`), never from tile geometry; `boundaryTilesFailed` → GeoJSON fallback;
  Explore's export fetches the GeoJSON on click.
- Overlays: `catalog.overlays` toggles (`?overlays=`, fetched on use), points clickable (`?feature=`), polygons
  hover-only; `utils/overlay-format.ts`; bivariate `?compare=`; "Colour by" `?measures=<overlay>:<prop>`. A property
  with `bands` uses `STATUS` colours + icon + label (`utils/value-bands.ts`), else quantiles on `SEQUENTIAL_ORANGE`.
  The card drops a property `group` with no value for the feature (`cardProperties`; ADR-0013 amendment).
  Every point overlay carries `uat` and `municipality` (wave 13, `UatPlacing`; a point outside every UAT has neither);
  the card links the municipality row (else the `uat` row) to `/places/<uat>`; layer notes reach the card as an input
  once the catalog details load (ADR-0044).
- Own licence (ADR-0018): `mapAttribution()` (`utils/attribution.ts`) adds the linked "© OpenStreetMap contributors" and
  licence to the map attribution for a dataset/overlay with `licence`; overlays offer "Download the data (GeoJSON)".
- Dark mode (ADR-0040): the self-hosted basemap switches flavor (`DARK_FLAVOR`: white → black, light → dark; same
  archive); the public fallback style stays light. Map colours go through `themedColor`; a switch re-colours in place
  (`applyTheme`, view kept). N/P step from the last requested place until the page passes it back (`stepRequested`).
