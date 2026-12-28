# God's Eye

Read when: you start on God's Eye: its services, cards and dossier.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

The full-screen map page `features/gods-eye` with the place dossier. One feature-local service per concern, provided
by the page (folder `README.md`, ADR-0062). Map base: [web-map](../web/web-map.md). Console readouts:
[gods-eye-console](gods-eye-console.md); time and transit: [gods-eye-time](gods-eye-time.md); area, pins, questions:
[gods-eye-analyst](gods-eye-analyst.md).

## How it works

- Layout: fills the window under the top bar, 8 px margins (`#main-content:has(> lx-gods-eye-page)` in `styles.scss`).
  Bottom edge = one 28 px bar: status strip left, MapLibre's credits right (one line, opens on hover or focus); every
  panel stays 40 px above the bottom. `.open-panel` is the map's toolbar; map buttons are icons with tooltips.
  Table open on a stage up to 1200 px (`STACKED_BELOW`): the right column (dossier, cards, summary) stands under the table, so
  the map keeps its own column. Narrow (window ≤ 960 px): the legend is folded to a button (`legend-fold/`). Widths are in
  `gods-eye.component.scss` and `panel-room.ts` (framing): change both. Test: `e2e/gods-eye-layout.spec.ts`.
- All state in query params (`map-url-state.ts`), written once data loaded; `UrlWrites` ignores the router's echo of
  its own writes. A bad link part (e.g. an `otime=` year the overlay lacks) gives a link notice, never a silent fallback.
  A link with `place=` and no `view=` frames the place; Back and Forward move the camera to their link.
- No fill by default: a link without `layer=` (or with an unknown one) shows the basemap only, on the basemap marked
  `godsEyeDefault` (Detailed; other maps draw the first, Light) (owner).
  Fill opacity 20 % by default (`?opacity=`); each place outlined in its own colour; coarse level below
  `DETAIL_ZOOM` (8), fine above. Tiled features open from a `feature=` link once a drawn tile holds them.
- Layer panel: period player, values select ([web-views](../web/web-views.md)), image download; `H` hides it. Dossier:
  place files (`shared/analytics/place-file-profile.ts`); a dataset loads only when the file cannot say.
- Scenes (ADR-0043): `Countries/<CC>/scenes.json` (strict loader `Core/Publishing/SceneFiles.cs`; ids checked by
  `CatalogScenes.Load`, a bad scene dropped as `scene.invalid`). Web `features/gods-eye/scenes`: cards, banner with
  look-for and caveats; opening writes every layer param + `scene=<id>`; changing layer, period, overlays etc. drops
  `scene=`; camera, place, basemap keep it. "Leave" keeps pins and area.
  A scene by municipality without `place` or `bbox` opens on the county with the most of its highest values and says so
  (ADR-0136: `scenes/scene-frame.ts` the rule, `gods-eye-scene-frame.service.ts` the wait). Whatever moves the camera for the
  page goes through `GodsEyeCamera` (`moves`), which ends that wait.
- Scheduled trains (ADR-0051, `features/gods-eye/timetable`): `timetables/<CC>.json` on first need; "scheduled, not
  live"; `trains=1`, `tdate`, `ttime`. Dossier departures behind "Show departures", offered only where the list can find a rail station
  (`timetable-stops`, at the stations' level, over the place and the places inside it, a region's through its counties' `memberOf`; shown as
  before if the index fails).
- Points nearby (`lx-nearby-points`, `shared/map/nearby.ts`): loaded point overlays within 5/10/25 km of the place; each
  checkbox and overlay switch shows the download size (`shared/map/overlay-size.ts`).
- Legend filter (`shared/map/kind-legend`, rules in `shared/map/overlay-kinds.ts`): each category of an overlay is a
  toggle, "only" leaves one, "Show all" ends it. Link `ohide=<overlay>:<value>~<value>,…` (empty value = features without
  a category). Only while categories colour the layer, not under a measure. Follow it: map, group counts, icon zoom, in
  view, view summary, area report, table, events, points nearby. Count everything and say so: the layer's total, "in this
  year", the GeoJSON download, a count question. Selecting a hidden feature shows its kind again.
  A loaded layer lists only the kinds it has, each with its count; one the shown year lacks stays as "none in this year"
  and counts neither as shown nor as missing. Tiled layers list every category.
- Pointing (`shared/map/map-pointing.ts`): `[lxPointsAt]` on a list row and the map's `pointedFeature`/`featurePointed`
  mark each other; mouse and keyboard focus only, never scrolls. Without the page's `MapPointing` the rows do nothing.
- A point's card says which count it is part of (`overlays/counted-in.component`, ADR-0120): the place's page at that row.
- What is around here (`area/gods-eye-around.component`): a tool of "Draw and measure" (one click, command `around`): the
  nearest of each kind (one per icon, `nearestOfKinds`) in a straight line. Every untiled, undated point layer; one not
  loaded yet is fetched only by its button, with its size. Known gaps (`map-gaps`) are said. Not in the link.
- Another year of a dated overlay rings its features in view once (`overlays/overlay-time/gods-eye-year-pulse.service`,
  40 at most). Each overlay row says the data's date: "as of" (the source's) or "downloaded" (the source gives none).
- Live layers (ADR-0050): `LiveLayerService` polls `liveUrl(layer, window)`; paused when hidden, in History, idle
  10 min or `saveData`; `live=`, `lwin=`. Feed adapters by `feed` kind (`usgs-geojson`, `emsc-fdsn-geojson`; never
  merged; `shared/live/README.md`); an unknown kind is said, never drawn. Each
  adapter names its events' `icon` (map rings, panel, events feed, summary). No key in the browser.
- EMSC answers 204 when it has no earthquake: a feed with no events, not a failure.
- The level filled is one the indicator has values at (`layerGeoLevels`), not only its dataset. A level without the year asked for shows another;
  the year comes back with a level that has it (`period-choice.ts`).
- A feature selected from the search, a pin or a link switches its layer to the feature's year.
