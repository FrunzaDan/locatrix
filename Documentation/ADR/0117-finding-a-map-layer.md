# ADR 0117: Finding a map layer: search, the ones used lately, ready-made sets

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed. Confirmed by the owner, 2026-12-23: the "Water and
  floods" set stays, with its size shown
- Builds on: ADR-0073 (command box), ADR-0075 (analyst words), ADR-0104 (written views), ADR-0095 (colour standard)

## Context

The layer panel lists about 30 layers in groups, plus trains, city transit and live layers, with no search. The command box
finds a layer only by name. Scenes are whole views (layers, colouring and camera), not a way to add a few layers.

## Decision

1. **Search at the top of "Overlays"**, over title, kinds, other words, category and description, with the command box's
   matcher (`matchRank`). Matches needing a typo come last, and are dropped when something matched as typed. Descriptions
   match as typed or by a word's start only. "Scheduled, not live" under the timetable layers is not searched.
2. **While a search is typed, the results stand in for every switch below** (assumed): no layer is listed twice.
3. **Recent layers**: at most 5, not those on, kept in this browser (`locatrix.recentLayers`). Only switches the reader turned
   (panel, finder, command box); never a link, scene or story. Sets are not counted (assumed). A row switched on in this
   list stays until the panel is opened again; clearing the list moves the focus to the search field.
4. **Ready-made sets are country content** (`views/layer-sets.json`). A figure names overlays in `layers`, and, new and
   optional, `scheduled` (`trains`, `transit`) and `live` (live layer ids). A set with a layer that cannot be switched on
   here is left out.
5. **A set adds, a scene replaces.** Pressing a set switches its layers on and keeps the rest; again, it switches off only
   what it switched on. No camera move, no fill. A layer another pressed set needs stays; one the reader turned by hand is
   theirs. All on already: the set says so and does nothing. What a set switched on lasts until the app is reloaded (assumed).
6. **Size**: the sum of the map layers' file sizes, "up to" for tiles; timetables and live feeds are said not to be counted.
7. **The build checks every view's layers** against the published overlays and live layers. A view naming an unknown one is
   left out whole and reported (`content.invalid`), as other view problems are.

## Consequences

- Every view that names a layer is now lost when that layer was never published (the app removed it silently before).
- After a reload a set whose layers came back with the link reads "already on"; its layers are switched off one by one.
