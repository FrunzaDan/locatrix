# God's Eye

## What it is

The full-screen map page `components/gods-eye` with the place dossier. Map base: [web-map](web-map.md).

## How it works

- God's Eye (`components/gods-eye`): fill opacity 40 % by default (`DEFAULT_OPACITY`, slider 20–100 %, `?opacity=`) and
  each place's outline in its own colour at full strength (`tintOutlines`: feature-state colour, `line-offset` inward);
  coarse level filled below `DETAIL_ZOOM` (8), fine above (fetched on first
  need); search via `fold()` (`utils/text.ts`); all state in query params (`map-url-state.ts`), rewritten only
  once data loaded; every link-following choice (place, period, layer, compare, opacity, overlays,
  measures, feature, basemap, borders, table, values) ignores the router's late echo of its own write (`UrlWrites`:
  `remember` before `navigate`, `isEcho`, `follow`; wave 12); basemaps from `APP_CONFIG.basemaps`; boundary attribution from `boundarySources`.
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
  on expand, "Open as a scatter" → `analytics?tab=correlation&x…&level`). Opening a scene navigates with every layer
  parameter plus `scene=<id>` (`utils/scene-url.ts`) and flies to its bbox, else the country's; a fine-level scene
  opens at zoom ≥ `DETAIL_ZOOM` (`fitBox` `minZoom`).
- The first settled URL write records `sceneLayerSignature`; a later change of layer, period, compare, overlays,
  measures, values, from or pop drops `scene=` and the banner. Camera, place, basemap and opacity keep it.
