# God's Eye

## What it is

The full-screen map page `features/gods-eye` with the place dossier. Console readouts (wave A): [gods-eye-console](gods-eye-console.md).
Map base: [web-map](web-map.md). Code: one
feature-local service per concern, provided by the page (map in the folder `README.md`, ADR-0062).

## How it works

- Tiled overlays: a click opens the card from the tile's properties; a `feature=` link to a tiled feature opens once a
  drawn tile holds it (map output `selectedFeatureFound`, `querySourceFeatures` on idle). An `otime=` year an overlay
  does not cover, or a bad part, is a link notice (`features/gods-eye/overlays/overlay-link.ts`), not a silent fallback.
- Fill opacity 20 % by default (`DEFAULT_OPACITY`, 10–100 %, `?opacity=`; a drag previews once per frame, the link is
  written on release); each place's outline in its own colour (`tintOutlines`, `line-offset` inward); coarse level below
  `DETAIL_ZOOM` (8), fine above (fetched on first need); search via `fold()`; all state in query params
  (`map-url-state.ts`), written once data loaded. `UrlWrites` (wave 12): every link-following choice ignores the router's
  echo of its own write (`remember` before `navigate`, `isEcho`, `follow`; `forget` on Back/Forward and on opening a
  scene). Basemaps from `APP_CONFIG.basemaps`; boundary attribution from `boundarySources`.
- Layer panel ([web-views](web-views.md)): period player (holds the fill level while playing, `heldLevel`), values
  select, image download. Dossier: place files (ADR-0037, `shared/analytics/place-file-profile.ts`), a dataset loaded only where the
  file cannot say (map period ≠ latest, other version).

## Scenes (ADR-0043, wave 13)

- `Countries/<CC>/scenes.json` (schema `Core/Publishing/scenes.schema.json`, strict loader `Core/Publishing/SceneFiles.cs`):
  per scene a title, question, look-for, caveats and a `view` (level, fill, compare?, overlays?, `measures?`
  `[{overlayId, property}]` (one per overlay, the overlay must be in `overlays`), values?/from?, place?, bbox?) and
  an optional scatter. `CatalogScenes.Load` checks every id against the catalog being written (dataset, indicator,
  level, period, `from`, overlay, measure against `OverlayStyle.Measures`, place, scatter); a bad scene is left out
  as an `error` `scene.invalid`; the rest go to `catalog.scenes`; Romanian inline, translated like spec texts. RO has
  7 (wave 24: `where-firms-are-born`).
- Web: `features/gods-eye/scenes` (cards atop the layer panel; banner with Leave, look-for, caveats, "Open as a
  scatter"). Card and banner answer in the click's frame; no URL write while the scene's link travels
  (`sceneNavigation`). Opening navigates with every layer parameter plus `scene=<id>` (`features/gods-eye/scenes/scene-url.ts`) and flies
  to its bbox (fine level: zoom ≥ `DETAIL_ZOOM`). Leave returns to the map before the first scene (`beforeScene`,
  `flyToView`; from a link: defaults and the country), focus on the card left. A later change of layer, period,
  compare, overlays, measures, values, from or pop drops `scene=` (`sceneLayerSignature`); camera, place, basemap,
  opacity keep it. No URL write while the router leaves the page (`navigatingAway()`, wave 14).
- Scheduled trains (ADR-0051): `features/gods-eye/timetable`, clock `features/gods-eye/timetable/timetable-clock.service.ts` (root; loads
  `timetables/<CC>.json` on first need): date within the validity, 24 h slider, "Now", chip "scheduled, not live";
  points + dashed straight segments (`dashed`, `noCard`) updated by `setData`; no animation. Table `lx-timetable-table`,
  dossier `lx-timetable-departures` (next three, behind "Show departures": the file loads on the button or when the
  overlay has it, ~0.3 MB, said before the click; a place without a station says so after it, as no station-place
  index is published; after the day's last train the next days' first ones, with their date). Logic in
  `features/gods-eye/timetable/timetable-clock.ts`, `features/gods-eye/timetable/timetable-map.ts`. URL: `trains=1`, `tdate=yyyy-MM-dd`, `ttime=HHMM` (followed like
  `live=`; the clock only while trains are on; scenes never write them); all reset when the page is destroyed.
- Points nearby (wave 17, `lx-nearby-points`, `shared/map/nearby.ts`): active, already loaded point overlays in the year shown
  within 5/10/25 km (default 10) of the place's box, straight-line, nearest first, 10 then "Show more" (+50), each with
  its chip and attribution; tiled point layers named "not listed"; a point overlay + a fine-level place loads `bounds-<level>.json`.
- Live layers (ADR-0050): `LiveLayerService` (page) polls only `liveUrl(layer, window)` at `refreshSeconds`; paused when
  hidden, in History, after 10 min idle, on `saveData`. Panel `lx-gods-eye-live`, table `.live-table`, dossier
  `lx-live-nearby` (100 km); `live=`, `lwin=` (never from scenes). Feed parsing, ring size, event words: the adapter of
  the layer's feed kind `feed` (`usgs-geojson`, `emsc-fdsn-geojson`: two quake layers, never merged; `kind` is the drawing, `points`; `src/app/shared/live/README.md`); an unknown feed kind is said in the panel, never drawn.

## UX waves (2026-12-05, agents G and E)

- Panels slide (`animate.enter`/`.leave`), the feature card pops; `H` on the focused map (`PANEL_KEY`, a page key via
  `extraKeys`) hides or shows the layer panel, remembered per tab (`sessionStorage` `lx-gods-eye-panel`); map control
  "Reset view" (`resetView` → `resetRequested`). Legend hover: `legendHighlight` → map `highlight`.
- Under the legend: the indicator's chip and "Open … in Explore"; dossier: name → place page, a chip per group, per
  indicator "Other views"; feature card: its layer's chip. Timings: `e2e/gods-eye-response.spec.ts`. Overlay switches
  show `categoryIcon`/`geometryIcon`; scene cards `[categories]`; overlay details fold; hover glow `lx-hover-glow`.
