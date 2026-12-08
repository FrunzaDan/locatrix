# God's Eye (`lx-gods-eye-page`)

The full-screen map page and its dossier (ai_docs/gods-eye.md, ADR-0062 split). The component keeps the wiring: the
link's inputs, the template and its effects, in the order they run. Each concern is a feature-local service provided
by the page (`providers`), so it lives and dies with the page; children inject them.

| File                                               | Concern                                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `gods-eye-link.service.ts`                         | The query inputs (bound by the page) and `UrlWrites` (the echo of the page's own write) |
| `map-url-state.ts`                                 | Pure parse/format of the link's values                                                  |
| `gods-eye-levels.service.ts`                       | Boundary levels, zoom (`DETAIL_ZOOM`), level names                                      |
| `gods-eye-panels.service.ts`                       | Layer panel open (per tab), table view open, padding for framing                        |
| `gods-eye-place.service.ts`                        | Selected place, dossier head, place search                                              |
| `gods-eye-layer-choice.service.ts`                 | Fill indicator (`layer=`) and second indicator (`compare=`)                             |
| `gods-eye-boundaries.service.ts`                   | Level filled, boundary files and tiles, outlines, level held while playing              |
| `gods-eye-values.service.ts`                       | Periods, value view, values shown, colour scale, legend words, period player            |
| `gods-eye-bivariate.service.ts`                    | Second indicator's values, 3 × 3 classes, map values and scale                          |
| `gods-eye-basemap.service.ts`                      | Basemap and fill opacity                                                                |
| `gods-eye-camera.service.ts`                       | Framing a place, "Reset view" (the page binds its map)                                  |
| `gods-eye-overlays.service.ts`, `overlay-entry.ts` | Overlays: on/off, files, measures, years, layers drawn, feature card, download          |
| `gods-eye-overlay-list.component.*`                | The overlay switches and legends of the layer panel                                     |
| `gods-eye-live-layers.service.ts`                  | Live layers (ADR-0050): link, mode, map layers, table, polite regions                   |
| `gods-eye-trains.service.ts`                       | Scheduled trains clock and the link (ADR-0051)                                          |
| `gods-eye-scene-state.service.ts`                  | Scenes: open, leave, leave on a layer change (ADR-0043)                                 |
| `gods-eye-dossier.service.ts`                      | Dossier from place files or datasets, band ranks, failures                              |
| `gods-eye-table.service.ts`                        | Table view rows, CSV context and credits, overlay tables                                |
| `gods-eye-credits.service.ts`                      | Sources, map attribution, image footer, source line and Explore link                    |
| `gods-eye-selection.service.ts`                    | Selecting a place or a feature (one at a time)                                          |
| `gods-eye-url.service.ts`                          | Writing the state back to the link once ready                                           |
| `gods-eye-link-notices.service.ts`                 | Parts of the opening link that could not be used                                        |
| `gods-eye-viewport.service.ts`                     | Wave A (ADR-0073): feature layers drawn, box in view, pointer, counts in view           |
| `overlay-groups.ts`                                | Overlay switches grouped by catalog category (pure)                                     |
| `view-summary/`                                    | What the view holds while nothing is selected; fold remembered per tab                  |
| `status-strip/`                                    | Text strip along the map's bottom: pointer, zoom, readout, live answers, data built     |
| `command/`                                         | Command box (Ctrl+K or /): commands, analyst questions (wave C), coordinates, keys      |
| `transit/`                                         | Wave B (ADR-0074): scheduled city transit: dates, positions, layers, panel, table       |
| `timeline/`                                        | Timeline bar: period, scheduled clock (play ×60/×300), live window                      |
| `events/`                                          | Event feed: the view summary's Events tab (live, dated overlays, data updates)          |
| `follow/`                                          | Vehicle card and following a train or city vehicle; its trail                           |
| `area/`                                            | Wave C (ADR-0075): draw a circle or polygon → area report; measure                      |
| `pins/`                                            | Watch list (`pins=`): pin button, list with values now                                  |
| `feature-search.ts`                                | Overlay features by name from the search index (pure)                                   |

Services depend only on those above them in their constructor (no cycles); signals stay lazy, so the page binds its
inputs (`GodsEyeLink.bind`) and map (`GodsEyeCamera.bind`) first thing in its constructor. The page's effects are
created in its constructor and call one service method each (`fetchActiveFiles`, `writeState`…), so their order is
the page's, as before the split. Specs: one per concern; shared setup in
`testing/gods-eye-page.ts` (`openGodsEye`, `state(Service)`) and `testing/gods-eye-overlay-data.ts`.
