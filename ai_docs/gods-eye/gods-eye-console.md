# God's Eye console (ADR-0073)

Read when: you change God's Eye's counts, summary, layer rows or status strip.
Last verified: 2026-12-25, 1c49b69d

## What it is

Readouts that make God's Eye read like an ops console: counts in view, the view summary, grouped layer rows, the
status strip, the command box and page keys, nearby from a point. Page: [gods-eye](gods-eye.md).

## Key files (`src/UI/src/app/`)

- Map outputs `boundsChanged`, `pointerMoved`; `placeAtPosition()`. `shared/map/in-view.ts` (`layerCountsInView`).
- `features/gods-eye/`: `gods-eye-viewport.service.ts`, `view-summary/`, `status-strip/`, `command/`
  (`gods-eye-commands.ts`), `overlay-groups.ts`. Keys: `godsEyeKeys` in `shared/map/map-keys.ts`.

## How it works

- Counts are computed in the browser on each camera move, by bounding box: say "in or crossing the view". A layer
  drawn from tiles says "not counted (map tiles)", never 0. No `aria-live` on counts.
- `MapControlsClearanceDirective` measures the top-right controls so the summary, dossier and timeline clear them.
- An overlay drawn from tiles, below their `minZoom`, draws nothing: its open panel says "Zoom in to see this layer"
  (`viewport.needCloserZoom`, from the map's `zoomChanged`); one hidden status region says it when the set changes.
- Its open panel has "Notes on the data" (catalog details, loaded when opened). A download is called partial
  (`overlays/overlay-file.ts`) when the file's own `fileFeatureCount` is below the overlay's `featureCount`.
- View summary (wide screens, nothing selected): places of the filled level in view, highest and lowest 3 (ranked
  only), drawn layers "N of M", live events; folds to "In view".
- Layer rows grouped by catalog category; status strip: pointer, zoom, readout, live feeds' last answer, data date.
- Command box (`Ctrl+K`/`⌘K` or `/`): fixed words from `$localize` lists (`command.words.*`), no language model; go,
  layer, colour by, year, live, trains (on, off, a time, `day`), panel, table, reset, help; unknown input names the closest command.
  Keys `H`, `L`, `[` `]` (period), `T` (trains), `/`. Narrow screens: keyboard only.
- Coordinates in search and "go" (`lat, lng`, comma decimals, `geo:`): selects the place whose polygon holds the point.
- Nearby from a point: a point card lists active point layers' points within 5–100 km.
