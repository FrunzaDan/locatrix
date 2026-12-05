# God's Eye

## What it is

The full-screen map page `components/gods-eye` with the place dossier. Map base: [web-map](web-map.md).

## How it works

- Tiled overlays: a click opens the card from the tile's properties; a `feature=` link to a tiled feature opens once a
  drawn tile holds it (map output `selectedFeatureFound`, `querySourceFeatures` on idle). An `otime=` year an overlay
  does not cover, or a bad part, is a link notice (`utils/overlay-link.ts`), not a silent fallback.
- God's Eye (`components/gods-eye`): fill opacity 20 % by default (`DEFAULT_OPACITY`, slider and link 10–100 %, `?opacity=`;
  older links keep theirs; a drag previews on the map once per frame, the link is written on release) and
  each place's outline in its own colour at full strength (`tintOutlines`: feature-state colour, `line-offset` inward);
  coarse level filled below `DETAIL_ZOOM` (8), fine above (fetched on first
  need); search via `fold()` (`utils/text.ts`); all state in query params (`map-url-state.ts`), rewritten only
  once data loaded; every link-following choice (place, period, layer, compare, opacity, overlays,
  measures, feature, basemap, borders, table, values) ignores the router's late echo of its own write (`UrlWrites`:
  `remember` before `navigate`, `isEcho`, `follow`; wave 12; `forget` on Back/Forward (`popstate`) and on opening a
  scene, whose values are never an echo even when equal to the last write); basemaps from `APP_CONFIG.basemaps`; boundary attribution from `boundarySources`.
- Layer panel (wave 11, [web-views](web-views.md)): period player under the period select (steps only on a bivariate
  map; while it plays the fill level is held, `playingChange` → `heldLevel`, with a notice; pause/stop or a place of
  another level releases it), values select (published only on a bivariate map), image download in the panel footer and the collapsed buttons.
- Place files (ADR-0037, `PlaceStore.place()`, null = none for the level → load as before): the God's Eye dossier reads them via `utils/place-file-profile.ts` (same `ProfileGroup`s as `placeProfile()`, ties share the better rank in both) and loads a dataset only where the file can't say (map period ≠ the latest, other version);

## Scenes (ADR-0043, wave 13)

- `Countries/<CC>/scenes.json` (schema `Publishing/scenes.schema.json`, strict loader `Publishing/SceneFiles.cs`):
  per scene a title, question, look-for, caveats and a `view` (level, fill, compare?, overlays?, `measures?`
  `[{overlayId, property}]` (one per overlay, the overlay must be in `overlays`), values?/from?, place?, bbox?) and
  an optional scatter. `CatalogScenes.Load` checks every id against the catalog being written (dataset, indicator,
  level, period, `from`, overlay, measure against `OverlayStyle.Measures`, place, scatter); a bad scene is left out
  as an `error` `scene.invalid`; the rest go to `catalog.scenes`; Romanian inline, translated like spec texts.
- Web: `components/gods-eye-scenes` (cards at the top of the layer panel; the banner with Leave, look-for and caveats
  on expand, "Open as a scatter" → `analytics?tab=correlation&x…&level`). The card and banner answer in the click's
  frame (`activeScene` set at once, its id remembered as an echo); the URL effect writes nothing while the scene's link
  is on its way (`sceneNavigation`), so a quick Leave stays left. Opening a scene navigates with every layer
  parameter plus `scene=<id>` (`utils/scene-url.ts`) and flies to its bbox, else the country's; a fine-level scene
  opens at zoom ≥ `DETAIL_ZOOM` (`fitBox` `minZoom`). "Leave scene" (owner, 2026-12-05) goes back to the map before the
  first scene opened here (`beforeScene`: its link without `scene`/`view`, and `flyToView` to its camera; a scene from
  a link leaves to the defaults and the country), and puts the focus on the card of the scene left; a layer change
  drops `beforeScene`.
- The URL effect never writes while the router navigates to another path (`navigatingAway()`): a write then would
  cancel a link out of God's Eye (wave 14).
- The first settled URL write records `sceneLayerSignature`; a later change of layer, period, compare, overlays,
  measures, values, from or pop drops `scene=` and the banner. Camera, place, basemap and opacity keep it.
- Scheduled trains (ADR-0051): `components/gods-eye-timetable`, clock `services/timetable-clock.service.ts` (root; loads
  `timetables/<CC>.json` on first need): date within the validity, 24 h slider, "Now", chip "scheduled, not live";
  points + dashed straight segments (`dashed`, `noCard`) updated by `setData`; no animation. Table `lx-timetable-table`,
  dossier `lx-timetable-departures` (next three). Logic in `utils/timetable-clock.ts`, `utils/timetable-map.ts`.
  The on/off is in the URL (`trains=1`, followed like `live=`; scenes never write it) and goes off when the page is
  destroyed; the clock's date and time are not in the URL.
- Live layers (ADR-0050): `LiveLayerService` (provided by the page) polls only `liveUrl(layer, window)` at
  `refreshSeconds`; pauses when hidden, in History, after 10 min idle and on `saveData`. Panel `lx-gods-eye-live`
  (History | Now, chip, window, summary on `L`), table `.live-table`, dossier `lx-live-nearby` (100 km). URL `live=`,
  `lwin=`; scenes never write them. `featureLayers` = overlays, then trains, then live.

## UX wave (2026-12-05, agent G)

- Panels slide (`animate.enter`/`.leave`), the feature card pops; `H` on the focused map (`PANEL_KEY`, a page key via
  `extraKeys`) hides or shows the layer panel, remembered per tab (`sessionStorage` `lx-gods-eye-panel`); map control
  "Reset view" (`resetView` → `resetRequested`). Legend hover: `legendHighlight` → map `highlight`.
- Under the legend: the indicator's `lx-source-chip` and "Open … in Explore"; dossier: name → place page, a chip per
  group, per indicator "Other views" (Explore, Compare, dataset page); feature card: its layer's chip.
- Response times: `e2e/gods-eye-response.spec.ts` (RESPONSE lines: click to DOM and frame, long tasks, WebGL draws).
