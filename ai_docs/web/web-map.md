# Web: map, overlays, tiles, basemap

Read when: you change the choropleth map, overlays, tiles or the basemap.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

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
  else quantiles on `SEQUENTIAL`. Every point carries `uat`/`municipality`; the card links the place page.
- Icons (ADR-0109): `MapFeatureLayer.icon` (one, or one per value of a property), `iconZoom`, `headingBy` (moving points: an arrow).
  Dots far out; closer in every point grows by `ICON_GROWTH` and shows its icon (sizes: `choropleth-map/marker-style.ts`). `overlayFeatureIcons()` says which: the catalog's
  `style.icon` / `categories[].icon`, else `THING_ICONS` (`shared/indicators/thing-icons.ts`). In lists `overlayIcon()`, in legends
  and cards `<lx-map-marker>`: the same picture as the map. `map-icons.ts` draws an icon as a map image when the map asks for it.
  A downloaded image waits for them (`map-export.ts`); its footer draws the same marks (`gods-eye-image-legend.ts`, `marker-canvas.ts`).
  A new kind of thing: a row in `THING_ICONS`; a new icon: `npm run icons:add -- <name>`.
- Groups (ADR-0109): points that overlap are one marker with their count, by default on file layers of 30+ points with an icon
  (`groupsPoints`); never vehicles, sized, banded or tiled points. Counts come from the features drawn (`shownFeatures`). A click zooms
  to where the group splits, or lists points at one place (`map-groups.ts`). `hidden`: kinds not drawn. On a line `icon` stands along it.
- `pointedFeature` / `featurePointed`: a list row and the map mark each other (`shared/map/map-pointing.ts` on the page's side).
- Lines (ADR-0045): width from `style.sizeBy`; 3 px hover slack (`shared/map/line-layer.ts`). Overlays by year:
  `lx-overlay-time`, `otime=<id>:<year>` for non-latest years.
- Feature layers (`choropleth-map/feature-layers.ts`) sync one by one: only an overlay added, removed or drawn
  differently (kind, colours, sizes, source, compared by value) touches the map; new features are `setData`; another
  year, kinds or icon zoom are set in place (its tiles stay), another order `moveLayer`. `reset()` (fill re-added, theme, style) re-adds all of
  them, removing first what was drawn.
- Own licence (ADR-0018): `mapAttribution()` adds "© OpenStreetMap contributors" for ODbL data. Credits are compact:
  on a map under 1,200 px they show on load, then fold to (i) after 6 s or the first pointer move (`createMap`).
- Hover: the glow, outline and circle ring are drawn by feature-state (`onlyHovered`), never `setFilter`: that parses every tile
  again. The card's trend is asked for after `PREVIEW_DELAY_MS` on one place (it can be the place's whole file), at once for a tap or
  the keyboard; `MapSpots.leave()` cancels it.
- Hover: `place-text` `card()` → `shared/hover-card` (bar, rank, parent, trend); `MapHoverLink` links a map with the
  page's rows and charts through `PointedPlace` (ADR-0123). Legend entries count their places and `highlight` dims the others.
- An open card is made anew when the values change under a resting pointer or after a tap (`map-pointer.ts`).
- Height: at least 360 px by default. In a box that sets the height (embed, place page) the host's `.map` needs
  `min-height: 0`, or the map runs over what is under it. The docked legend under a narrow map is
  `min(172px, 45%)` high, so a short embed keeps its map and buttons (`e2e/map-height.spec.ts`).
- Key hints (`.keys-room`, only with keyboard focus): at the bottom, under the hover card. A page with panels over its
  map sets `--lx-map-keys-top/bottom/left/right`; a room under 260 px keeps only "? all keys", under 64 px nothing.
- Options: `opacityBy`, `outlined`, `dashed`, `noCard`, `cameraPartner` (two maps, one camera; `cameraLink` 'relative': each its own place, moved alike), `pulse()`,
  `extraKeys`, `cooperativeGestures`, `drawing`. Small maps: `shared/map/small-multiples/` (SVG, no MapLibre), as a card of one figure `shared/map/key-map/`.
- Places and people in each colour (`shared/map/people-bars/`, Explore and God's Eye's layer panel): shares of places and of people per
  colour. Population by `concept`, the nearest year with values at the level (`countedPopulation`); built on screen only, kept while a play
  runs. Not for two indicators or Compare. Ranges are the places' own lowest and highest, not the class edges.
  A map of changes says "the change is …" with both periods; places without a value get their own sentence.
- Places as circles (ADR-0134): Explore's "Areas | People" (`features/explore/draw/`, `draw=people` in the link, areas left out) passes
  `circles` to the map: area = people (`shared/map/people-circles/`), the fill's colours, one size per person at every level. Middles from
  `levelCentres`, people from `countedPopulation`, both read only once chosen. A size legend for the zoom shown, also under a downloaded
  image. Off with a reason beside a split map or without a population; the choice stays in the link.
- Schools (ADR-0107): three layers of the ministry's units (`ro-edu-kindergartens`, `ro-edu-schools`, `ro-edu-schools-high`) at approximate
  positions, before the OpenStreetMap one, which stays. GeoJSON without tiles, so "nearest" and "Points nearby" can list them.
- What a layer lacks: the written view `map-gaps` (ADR-0104) gives each layer's known gap, the figures that show it, words for features
  the source leaves unnamed, and in `<layer>/words` other words people ask for it by ("nearest school"). Draw or list a layer's file through `featureNamer` (`core/stores/country-content.ts`).
