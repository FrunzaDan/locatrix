# God's Eye console (wave A, ADR-0073)

## What it is

The readouts that make God's Eye read like an ops console (after gods-eye-view, without its graphics): counts in
view, the view summary, grouped layer rows, the status strip, the command box and page keys, nearby from a point.
Page basics: [gods-eye](gods-eye.md); map: [web-map](web-map.md).

## Key files (`src/UI/src/app/`)

- `shared/map/choropleth-map/`: outputs `boundsChanged` (`MapBounds` [w, s, e, n], on load and after each move),
  `pointerMoved` (`MapPosition` [lng, lat] | null, mouse only, once per frame); `placeAtPosition(position)` (the place
  drawn there once the map settles); `MapFeaturePick.position` (a point's drawn position, also for tiled layers).
- `shared/map/in-view.ts`: `countInView`, `layerCountsInView` (points inside; lines and areas whose box meets the
  view; the year shown; tiled → null).
- `features/gods-eye/gods-eye-viewport.service.ts` (`GodsEyeViewport`): `featureLayers` as drawn, `box`, `cursor`,
  `countsInView` by map layer id.
- `features/gods-eye/view-summary/`, `status-strip/`, `command/`, `overlay-groups.ts`.

## How it works

- **Counts:** computed in the browser from loaded files on each camera move; a tiled layer says "not counted (map
  tiles)", never 0; nothing before the map has reported its box. No `aria-live` on any count or the pointer.
- **Right column and timeline clear the map controls:** `MapControlsClearanceDirective` on the stage measures the
  top-right control column (labelled "Reset view", "Keyboard") and sets `--lx-map-controls-right`; the summary, its
  button, the dossier and the timeline bar are placed by it (2026-12-08: the summary covered "Keyboard" and "Now").
- **View summary** (`lx-gods-eye-view-summary`, right column, only while nothing is selected, wide screens): context
  line, places of the filled level in or crossing the view (boxes from polygons, or `bounds-<level>.json` for a tiled
  level, fetched while it shows), highest and lowest 3 in view (ranked indicators only, gaps left out, buttons go to
  the place, indicator chip), drawn layers "N of M", live events in view. Folds to an "In view" button
  (`sessionStorage` `lx-gods-eye-summary`). Pure logic `view-summary/view-summary.ts`.
- **Layer rows:** overlay switches grouped by catalog category (`overlay-groups.ts`, catalog order, icon, "n on");
  an active row reads "period · total · N in view" + status; live rows get `countsInView` (input of `lx-gods-eye-live`).
- **Status strip** (`lx-gods-eye-status-strip`, bottom-left, ≤ 50 % wide, clear of the attribution): pointer, zoom,
  a templated readout (place, level, period, map layers, features in or crossing the view), live feeds' last answer
  (`GodsEyeLiveLayers.liveAnswers`), "Data built <date>" → Data operations. Narrow screens: the readout only.
- **Command box** (`lx-gods-eye-command`, `Ctrl+K`/`⌘K`, or `/` outside a text field): a modal with a combobox;
  words from `$localize` lists (`command.words.*`), fixed rules, no language model: go (place or coordinates), layer,
  colour by, year, live, trains (on/off/hh:mm), panel, table, reset, help; unknown input names the closest command.
  Actions in `command/gods-eye-commands.ts`. Page keys (`godsEyeKeys` in `shared/map/map-keys.ts`): `H`, `L`, `[`
  `]` step the period (more than one period), `T` trains (with a timetable), `/`.
- **Coordinates:** search and "go" read `lat, lng`, `lat lng`, comma decimals, hemispheres and `geo:`; outside the
  country's box a disabled line. Going there selects the place whose loaded polygon holds the point (never the
  nearest), then, when the map settles, the place it draws there (a level from tiles) unless the reader chose another.
- **Nearby from a point:** a point's feature card lists the active point layers' points within 5–100 km (default 10,
  the same radii as places), straight-line, itself left out; a click selects one (`pointSelected`).

## Gotchas

- Counts are boxes, not shapes: a river crossing a corner of the view counts. Say "in or crossing the view".
- The trains' dashed segments are not listed as a layer; live layers appear under "Live", not among the layers.
- `[` `]` need AltGr on some keyboards, and the map ignores keys with Ctrl/Alt: use "year …" in the command box.
- Narrow screens have no button for the command box (keyboard only).
