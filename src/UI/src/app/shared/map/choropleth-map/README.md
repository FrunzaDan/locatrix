# `lx-choropleth-map`

The MapLibre map every page draws on. Purely presentational: values, scale, selection, overlays and feature layers
are inputs; clicks, keys, camera moves and tile errors are outputs. Concepts: `ai_docs/web-map.md`; layout: ADR-0062.

## Files (one concern each)

- `choropleth-map.component.ts`: inputs, outputs, lifecycle, `sync()` in order, the list of keys, public
  `flyToView`/`fitBox`/`pulse`/`exportImage`; re-exports the public types (`map-types.ts`).
- `map-setup.ts` (style or boundaries-only fallback, first camera, controls), `map-sources.ts` (GeoJSON or PMTiles).
- `place-layers.ts` / `place-paint.ts` (pure): place fills as feature-state, gap hatching, outlines, hover, selection.
  `fill-fade.ts`: cross-fade of old colours into new ones. `boundary-overlay.ts`: outline-only `overlay` input.
- `feature-layers.ts` / `feature-style.ts` (pure expressions): overlay points, lines, polygons, by year; hit test.
- `map-spots.ts`: what is at a screen point (tooltip, card feature, place).
- `map-pointer.ts`: hover, tooltip, click to select. While `drawing`, a click is `mapClicked` (no selection, no
  double-click zoom).
- `map-keyboard.ts`: centre mark, Enter/Space, N/P, Escape, ?, and page keys. A page key that claims a map key
  (e.g. Enter while drawing) replaces it.
- `place-text.ts`: words about a place, its hover card, the N/P order. `map-hover.ts`: `placeHovered` / `hoverPlace`.
- `map-camera.ts`; `map-partner.ts` (two maps, one camera, no echo); `map-export.ts` (PNG with credits; pulse ring).

## Rules

- Parts are plain classes made by the component with the signals they read (`*Inputs`); none injects anything.
- MapLibre layer and source ids are private to the part that adds them. The order of `sync()` keeps the fill below
  the outline overlay and the feature layers.
- Colours go through `themedColor` (`core/theme/palette.ts`); all text through `$localize` with `@@maps.choroplethMap.*`.
