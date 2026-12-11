# `lx-choropleth-map`

The MapLibre map every page draws on (Explore, God's Eye, embed, place page, residuals). Purely presentational:
values, scale, selection, overlays and feature layers are inputs; clicks, keys, camera moves and tile errors are
outputs. Concepts: `ai_docs/web-map.md`; layout rules: ADR-0062.

## Files (one concern each)

- `choropleth-map.component.ts`: Inputs, outputs, lifecycle (create, effects, destroy), `sync()` in order, the list of keys, public `flyToView`/`fitBox`/`pulse`/`exportImage`. Re-exports the public types.
- `map-types.ts`: Public types (`MapFeatureLayer`, `MapOverlay`, `MapBoundaries`, `MapView`, …) and `isTiled`.
- `map-setup.ts`: Creating the map: style or boundaries-only fallback, first camera, MapLibre's texts, controls.
- `map-sources.ts`: GeoJSON or PMTiles sources (worker and `pmtiles://` protocol), place ids, same-boundaries test.
- `place-layers.ts`: The places: fill colours and values as feature-state, gap hatching, outlines, hover, selection, theme.
- `place-paint.ts`: Pure paint of the places: opacity, outlines, hatch image, when colours are set again or fade.
- `fill-fade.ts`: The cross-fade of old colours into new ones (a still over the map).
- `boundary-overlay.ts`: Outline-only boundaries above the fill (`overlay` input).
- `feature-layers.ts`: Overlay layers (points, lines, polygons, by year): add, keep, new data, rebuild; hit test; tiled selection.
- `feature-style.ts`: Pure MapLibre expressions of a feature layer: colour, radius, opacity, order, year filter, theme.
- `map-spots.ts`: What is at a screen point: tooltip and its sentence, the feature that opens a card, the place.
- `map-pointer.ts`: Mouse: hover, tooltip, click to select; while `drawing`, a click is `mapClicked` (crosshair, no selection, no double-click zoom).
- `map-keyboard.ts`: Keyboard and the live region: centre mark, Enter/Space, N/P, Escape, ?, page keys (a page key that claims a map key, e.g. Enter while drawing, replaces it).
- `place-text.ts`: Words about a place (value, flag, better/worse, rank), its hover card (`card()`, `shared/hover-card`) and the N/P order.
- `map-hover.ts`: The pointer's position (`pointerMoved`) and the hover shared with the page: `placeHovered` out, `hoverPlace` in.
- `map-camera.ts`: Camera flights and the reported view.
- `map-partner.ts`: Two maps with one camera (`cameraPartner`, Explore's swipe map): every move copied both ways, no echo.
- `map-export.ts`: PNG of the map with its credits; the pulse ring of a live event.

## Rules

- Parts are plain classes made by the component with the signals they read (`*Inputs`); none injects anything.
- MapLibre layer and source ids are private to the part that adds them; the order of `sync()` keeps the fill below
  the outline overlay and the feature layers.
- Colours go on the map through `themedColor` (`core/theme/palette.ts`); no text outside `$localize` with its
  `@@maps.choroplethMap.*` id.
