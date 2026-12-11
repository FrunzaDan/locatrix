# Web: map, overlays, tiles, basemap

## What it is

The MapLibre choropleth map, its levels, basemap, tiled boundaries, overlays and map attribution.

## Key files
- `shared/map/choropleth-map/` (README.md): the component keeps inputs, outputs, lifecycle and `sync()`; one part per
  file: `place-layers` (fill, gaps, outlines, hover, selection), `boundary-overlay`, `feature-layers` + `feature-style`
  (overlays), `map-sources` (GeoJSON/PMTiles), `map-pointer`, `map-keyboard`, `map-spots`, `place-text`, `map-setup`,
  `map-camera`, `map-export`, `fill-fade`; types in `map-types.ts`, re-exported by the component (pages import them there).

## How it works

- Hover (2026-12-10, ADR-0080 amendment): `place-text` `card()` → `shared/hover-card` (bar, rank, parent via
  `PARENT_NAME`, hint `hoverHint`, trend `hoverTrend`, added async); `map-hover` `MapHoverLink`: `placeHovered` out,
  `hoverPlace` in (outlined while the pointer is off the map). Legend entries count their places; `lx-swatch-legend`.

- Legend (wave 15): category labels, notes under the title, no strip for categorical indicators. Line chart: `LineSeries.band`
  is a stacked area named like its line, "Shaded band: <label>" under the chart.
- Level roles (`shared/map/map-levels.ts`, ADR-0035): the two finest boundary levels are the drill-down pair (`coarse`,
  `fine`); coarser ones are `extra` (development regions), listed and mapped where a dataset has values, never drilled.
  `defaultMapLevel()`: the pair's coarse level if the dataset has it, else its first extra level, else the fine one.
  Explore (toggle per level, disabled without data), God's Eye (fill, county outlines over a region fill), dashboard
  rankings and the correlation default use it. Test fixture: `testing/other-levels.ts` `AreasProvincesParishes`.
- Map (`lx-choropleth-map`, MapLibre 6): worker from `vendor/maplibre/` (`setWorkerUrl`), feature-state recolouring,
  a notice without WebGL2. Levels from `levels[].hasBoundaries`; never hard-code `'nuts3'`/`'lau'`.
- Basemap (ADR-0019): `APP_CONFIG.basemaps[].sources` in order (`pmtiles` self-hosted folder `baseUrl`, then a `style`
  URL); `BasemapService.styleOf()` checks each once and the page passes `[basemapStyle]` (null = boundaries only) to the
  map. Style from `@protomaps/basemaps` in `shared/map/basemap-style.ts` (3D buildings, credits). Host change = `baseUrl`.
- Tiled overlays (`info.tiles`, ADR-0016): drawn from `pmtiles://` (protocol registered with the worker), GeoJSON never
  fetched; `MapFeatureLayer.data` is a collection or `{url, layer}`; tile errors → `featureLayerFailed` → "could not be loaded".
- `style.ordered` (ADR-0022, the population grid): ordered classes on `SEQUENTIAL_ORANGE` (neutral, no icon) and
  `MapFeatureLayer.solid` (75 % opacity, no outlines, no fill antialiasing, so adjacent cells show no seams).
- Tiled boundaries (`country.boundaryTiles[level]`, ADR-0016 amendment; UATs today): the map's `boundaries` / `MapOverlay`
  take a collection or `{url, layer, ids}` (`isTiled`); feature-state uses `sourceLayer`. Places are framed from
  `bounds-<level>.json` (`GeographyStore.bounds`), never from tile geometry; `boundaryTilesFailed` → GeoJSON fallback;
  Explore's export fetches the GeoJSON on click.
- Overlays: `catalog.overlays` toggles (`?overlays=`, fetched on use; ids `<cc>-…`, a former id in a link is rewritten by
  `core/ids/former-ids.guard.ts`, ADR-0063), points clickable (`?feature=`), polygons hover-only; `shared/map/overlay-format.ts`; bivariate `?compare=`; "Colour by" `?measures=<overlay>:<prop>`. A property
  with `bands` uses `STATUS` colours + icon + label (`features/gods-eye/overlays/value-bands.ts`), else quantiles on `SEQUENTIAL_ORANGE`.
  The card drops a property `group` with no value for the feature (`cardProperties`; ADR-0013 amendment).
  Every point overlay carries `uat` and `municipality` (wave 13, `LowestLevelPlacing`; a point outside every UAT has neither);
  the card links the municipality row (else the `uat` row) to `/places/<uat>`; layer notes reach the card as an input
  once the catalog details load (ADR-0044).
- Line overlays (ADR-0045, wave 14): `kind: 'line'` is a MapLibre line layer below the place labels; width from
  `style.sizeBy` over `sizeDomain` (0.75–4 px), else 1.5 px; colour by category; hover and click with 3 px of slack;
  points and lines open the card (`shared/map/line-layer.ts`; a tiled layer's card is built from tile properties,
  `MapFeaturePick`). A `feature=` link to a tiled line opens no card until clicked (no GeoJSON loaded).
- Overlays by year (ADR-0045): an overlay with `time` shows one year (the latest by default) with `lx-overlay-time`
  (year select + period player, `fixesColours=false`), URL `otime=<id>:<year>,…` only for non-latest years (an unknown
  year falls back silently); `MapFeatureLayer.filter` / `shownFilter()` slice the date property in GeoJSON and tiles.
- Own licence (ADR-0018): `mapAttribution()` (`shared/map/attribution.ts`) adds the linked "© OpenStreetMap contributors" and
  licence to the map attribution for a dataset/overlay with `licence`; overlays offer "Download the data (GeoJSON)".
- Dark mode (ADR-0040): the self-hosted basemap switches flavor (`DARK_FLAVOR`: white → black, light → dark; same
  archive); the public fallback style stays light. Map colours go through `themedColor`; a switch re-colours in place
  (`applyTheme`, view kept). N/P step from the last requested place until the page passes it back (`stepRequested`).
- Feature layer options: `opacityBy` (a 0–1 property), `outlined` (rings), `dashed`, `noCard` (tooltip only); map inputs
  `cameraPartner` (two maps, one camera, `map-partner.ts`) and `controlsPosition: 'none'`;
  `pulse(lng, lat, color)` grows one ring per new live event (none under reduced motion); `extraKeys`/`extraKey` add
  page keys to the help; a change of `data` alone goes through `setData` (`onlyDataChanged`).
- Needless work (UX wave): `sync()` sets every place's feature-state (colour, value) only when boundaries, values,
  scale or theme changed (`sameStates`); opacity, selection, outlines and overlays no longer re-upload every tile.
  `highlight` (a legend entry, `MapHighlight`) dims the other places with one paint expression over the feature-state
  (`highlightCondition`: class by drawn colour, no data and gaps by the no-data colour); `resetView` adds a control.
- Small maps (UX wave 3): `shared/map/small-multiples/` (README) draws SVG paths from a level's GeoJSON, projected
  once per features array, with a roving-focus list for the keyboard; no MapLibre per map. `cooperativeGestures` on
  `lx-choropleth-map`: the wheel scrolls the page (Overview maps).
