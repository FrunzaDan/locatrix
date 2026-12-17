# `lx-choropleth-map`

The MapLibre map every page draws on. Purely presentational: values, scale, selection, overlays and feature layers
are inputs; clicks, keys, camera moves and tile errors are outputs. Concepts: `ai_docs/web-map.md`.

## Rules

- Parts are plain classes made by the component with the signals they read (`*Inputs`); none injects anything.
- MapLibre layer and source ids are private to the part that adds them. The order of `sync()` keeps the fill below
  the outline overlay and the feature layers.
- Colours go through `themedColor` (`core/theme/palette.ts`); all text through `$localize` with `@@maps.choroplethMap.*`.
