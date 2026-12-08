# ADR-0073: God's Eye as a console: view summary, counts in view, status strip, command box

**Status:** Proposed (wave A, 2026-12-07; owner: "do wave A, don't do e2e tests"; plan questions assumed).

## Context
- The owner asked for God's Eye to feel more like gods-eye-view (github.com/bilawalsidhu/gods-eye-view, MIT), but
  without its graphics (3D globe, photoreal tiles, sensor shaders, CCTV). Below the graphics, its feel comes from how
  much it says at once: every layer with a live count, a context panel that is never empty, a text HUD, keyboard and
  typed commands, and "nearby" from any tracked item.
- God's Eye already has the data (overlays, live quakes, scheduled trains, scenes, dossier, points nearby). The panels
  speak only about a selection; with nothing selected the right side of the map is empty, and nothing says what the
  current view holds.
- Static-first (ADR-0001), no keys or proxy (ADR-0053), no invented numbers, no named people, WCAG 2.2 AA.

## Options
1. **A console over the existing map:** the map reports its box and the pointer; one page service counts what is in
   view from files already loaded; a view summary panel, counts on the layer rows, a status strip and a command box
   read from it.
2. A separate "console" page next to God's Eye (a second map, a second state in the link).
3. Leave God's Eye as it is and add the readouts to Explore.

## Decision
- Option 1.
- **Map seams:** `lx-choropleth-map` emits `boundsChanged` (`[west, south, east, north]`, on load and after each move)
  and `pointerMoved` (mouse only, once per frame, null on leave). Pages that do not listen are unchanged.
- **Counts in view** (`shared/map/in-view.ts`, page service `GodsEyeViewport`): a point counts when inside the view, a
  line or area when its bounding box meets it (said in the UI as "in or crossing the view"); the year shown for an
  overlay by year; layers drawn from tiles have no count (null), shown as "not counted (map tiles)", never 0.
- **View summary** (right column, only while nothing is selected, wide screens, can be folded): what the view holds,
  computed in the browser from published files, each line with its source.
- **Layer rows:** grouped by the catalog's own categories; each row says count in view, total, period, status.
- **Status strip:** pointer position, zoom, level and period, a templated one-line readout (no language model), live
  feeds with their last answer, when the data was built. Never covers the map's attribution.
- **Command box** (`Ctrl+K` or `/`): commands read by fixed rules in the build's language; search accepts decimal
  coordinates and `geo:` URIs.
- **Nearby from a feature:** a selected point lists the points of other loaded layers around it (5–100 km), like a
  place's "Points nearby".
- Nothing new goes in the link except what each control already writes; the summary's fold and the console look are
  remembered per tab (`sessionStorage`), like the layer panel.

## Consequences
- More text on the map page; each new readout is a computed number from published files and carries its source.
- Counting runs on every camera move over the loaded GeoJSON (largest loaded layer ~17k points; bounds cached per
  feature). Tiled layers stay uncounted until a host or M2 offers counts.
- The command box is a second way to reach the same actions; the layer panel stays the reference.
- Not in this decision (later waves): one timeline bar, an event feed, scheduled city transit, follow a train, drawing
  an area, analyst questions, new live sources.
