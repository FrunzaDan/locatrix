# God's Eye (`lx-gods-eye-page`)

The full-screen map page and its dossier (`ai_docs/gods-eye.md`, ADR-0062 split). The component keeps the wiring:
the link's inputs, the template and its effects, in the order they run. Each concern is a feature-local service in
the page's `providers`, so it lives and dies with the page; children inject them.

## Services (`gods-eye-<name>.service.ts`, in dependency order)

1. `link` (query inputs, `UrlWrites` echo; pure parse/format in `map-url-state.ts`), `levels` (`DETAIL_ZOOM`),
   `panels` (layer panel, table view, framing padding), `place` (selected place, dossier head, place search).
2. `layer-choice` (`layer=`, `compare=`), `boundaries` (level filled, files and tiles, level held while playing),
   `values` (periods, scale, legend, period player), `bivariate` (3 × 3 classes), `basemap`, `camera`.
3. `overlays` (+ `overlay-entry.ts`, `overlay-groups.ts`, `overlays/`, `gods-eye-overlay-list.component`),
   `live-layers` (ADR-0050), `trains` (ADR-0051), `scene-state` (ADR-0043).
4. `dossier`, `table`, `credits`, `selection` (one place or feature at a time), `url` (writes state back once
   ready), `link-notices` (parts of the opening link that could not be used), `viewport` (ADR-0073).

## Sub-folders

`view-summary/`, `status-strip/`, `command/` (Ctrl+K or /), `transit/` (ADR-0074) and `timetable/`, `timeline/`,
`events/`, `follow/`, `area/` (ADR-0075: draw and measure), `pins/` (`pins=`), `dossier/`, `live/`, `scenes/`,
`feature-table/`, `bivariate-legend/`. `feature-search.ts`: overlay features by name (pure).

## Rules

- A service depends only on services listed before it (no cycles). Signals stay lazy, so the page
  binds its inputs (`GodsEyeLink.bind`) and map (`GodsEyeCamera.bind`) first thing in its constructor.
- The page's effects are created in its constructor and call one service method each, so their order is the page's.
- Specs: one per concern; shared setup in `testing/gods-eye-page.ts` (`openGodsEye`, `state(Service)`) and
  `testing/gods-eye-overlay-data.ts`.
