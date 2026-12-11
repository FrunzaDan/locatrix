# ADR-0073: God's Eye as a console: view summary, counts in view, status strip, command box

**Status:** Proposed (wave A, 2026-12-07; owner: "do wave A, don't do e2e tests").

## Context
- The owner asked for God's Eye to feel like gods-eye-view (github.com/bilawalsidhu/gods-eye-view, MIT) without its
  graphics: every layer with a live count, a context panel that is never empty, a text HUD, typed commands.
- God's Eye spoke only about a selection; with nothing selected the right side was empty. Rules hold: static-first
  (ADR-0001), no keys (ADR-0053), no invented numbers, no named people, WCAG 2.2 AA. A separate console page was
  rejected (a second map and a second link state).

## Decision
- **Map seams:** `lx-choropleth-map` emits `boundsChanged` and `pointerMoved` (mouse, once per frame).
- **Counts in view** (`shared/map/in-view.ts`, page service `GodsEyeViewport`): a point counts when inside, a line or
  area when its bounding box meets the view ("in or crossing the view"); the shown year for overlays by year; tiled
  layers say "not counted (map tiles)", never 0.
- **View summary** (right column, only while nothing is selected, foldable): what the view holds, from published
  files, each line with its source.
- **Layer rows** grouped by catalog category, each with count in view, total, period and status.
- **Status strip:** pointer, zoom, level and period, a templated readout (no language model), live feeds' last answer,
  build time; never covers the map's attribution.
- **Command box** (`Ctrl+K` or `/`): fixed-rule commands; search takes decimal coordinates and `geo:` URIs.
- **Nearby from a feature:** a selected point lists other loaded layers' points around it (5–100 km).
- The link gains nothing new; the summary's fold is kept per tab (`sessionStorage`).

## Consequences
- Each readout is a computed number from published files with its source; counting runs on every camera move over
  loaded GeoJSON. The layer panel stays the reference; the command box is a second way in.
