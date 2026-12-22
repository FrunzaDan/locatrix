# Web: map, overlays, tiles, basemap

## What it is

The MapLibre choropleth map `lx-choropleth-map` (`shared/map/choropleth-map/`, README there lists its parts), its
levels, basemap, tiled boundaries, overlays and attribution. Colours: [web-colour-a11y](web-colour-a11y.md).

## How it works

- MapLibre 6, worker from `vendor/maplibre/`, feature-state recolouring; a notice without WebGL2. `sync()` sets
  feature-state only when boundaries, values, scale or theme changed. Types in `map-types.ts`, re-exported by the component.
- Level roles (`shared/map/map-levels.ts`, ADR-0035): the two finest boundary levels are the drill-down pair
  (`coarse`, `fine`); coarser ones are `extra` (regions), mapped but never drilled. `defaultMapLevel()`.
- Basemap (ADR-0019): `APP_CONFIG.basemaps[].sources` in order (self-hosted `pmtiles`, then a `style` URL);
  `BasemapService.styleOf()`; style from `@protomaps/basemaps` (`shared/map/basemap-style.ts`); dark mode switches flavor.
- Tiled boundaries (`country.boundaryTiles`, ADR-0016): `{url, layer, ids}`; places framed from `bounds-<level>.json`,
  never tile geometry; tile failure → GeoJSON fallback. A place under ~1 px is a point feature in the tiles, drawn by
  the `lx-dot` circle layer with its fill colour, so no UAT vanishes at low zoom.
- Overlays: `?overlays=` (fetched on use; a former id is rewritten by `core/ids/former-ids.guard.ts`), points and lines
  clickable (`?feature=`), polygons hover-only; tiled overlays drawn from `pmtiles://`, card from tile properties,
  except when the year shown is the GeoJSON's own (`filePeriod`): then the file is drawn (`drawsFile`,
  `shared/map/overlay-time.ts`), and the tiles only if it fails to load. Property `bands` → `STATUS` colours + icon;
  else quantiles on `SEQUENTIAL_ORANGE`. Every point carries `uat`/`municipality`; the card links the place page.
- Lines (ADR-0045): width from `style.sizeBy`; 3 px hover slack (`shared/map/line-layer.ts`). Overlays by year:
  `lx-overlay-time`, `otime=<id>:<year>` for non-latest years.
- Feature layers (`choropleth-map/feature-layers.ts`) sync one by one: only an overlay added, removed or drawn
  differently (kind, colours, sizes, source, compared by value) touches the map; new features are `setData`, another
  year `setFilter` (its tiles stay), another order `moveLayer`. `reset()` (fill re-added, theme, style) re-adds all of
  them, removing first what was drawn.
- Own licence (ADR-0018): `mapAttribution()` adds "© OpenStreetMap contributors" for ODbL data. Credits are compact:
  on a map under 1,200 px they show on load, then fold to (i) after 6 s or the first pointer move (`createMap`).
- Hover: `place-text` `card()` → `shared/hover-card` (bar, rank, parent, trend); `MapHoverLink` links a map with rows
  or another chart. Legend entries count their places and `highlight` dims the others.
- Height: at least 360 px by default. In a box that sets the height (embed, place page) the host's `.map` needs
  `min-height: 0`, or the map runs over what is under it. The docked legend under a narrow map is
  `min(172px, 45%)` high, so a short embed keeps its map and buttons (`e2e/map-height.spec.ts`).
- Key hints (`.keys-room`, only with keyboard focus): at the bottom, under the hover card. A page with panels over its
  map sets `--lx-map-keys-top/bottom/left/right`; a room under 260 px keeps only "? all keys", under 64 px nothing.
- Options: `opacityBy`, `outlined`, `dashed`, `noCard`, `cameraPartner` (two maps, one camera), `pulse()`,
  `extraKeys`, `cooperativeGestures`, `drawing`. Small maps: `shared/map/small-multiples/` (SVG, no MapLibre).
