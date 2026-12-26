# `lx-choropleth-map`

The MapLibre map every page draws on. Purely presentational: values, scale, selection, overlays and feature layers
are inputs; clicks, keys, camera moves and tile errors are outputs. Concepts: `ai_docs/web/web-map.md`.

## Rules

- Parts are plain classes made by the component with the signals they read (`*Inputs`); none injects anything.
- MapLibre layer and source ids are private to the part that adds them. The order of `sync()` keeps the fill below
  the outline overlay and the feature layers.
- Icons are the app's own (`map-icons.ts`): name one in `MapFeatureLayer.icon` and it is drawn when needed; never a sprite or an
  image file. Counts of groups are images too: no basemap font is needed.
- Every size of a marker is in `marker-style.ts`, which other pictures of markers read too.
- `marker-canvas.ts` paints a mark on a canvas: the map's images and the legend under a downloaded image (`map-export.ts`).
- Colours go through `themedColor` (`core/theme/palette.ts`); all text through `$localize` with `@@maps.choroplethMap.*`.

## Places as circles (ADR-0134)

- `circles` (`people-circles/people-circles.ts`) draws each place as a circle instead of its area: `place-circles.ts`, owned by
  `place-layers.ts`, which sets colours, hover and selection on both and asks the circles first what is at a point, then the areas.
- They are added above the feature layers: no page uses both.

## Feature layers, by file

- `feature-kinds.ts`: which features are drawn (year, kinds left on) and whether they are grouped. `feature-style.ts`: colour, size and
  order expressions. `feature-groups.ts`: the source options, colour and words of groups.
- `feature-drawing.ts`: a layer's sources and map layers as plain specifications, bottom first (`drawnIds`). `feature-layers.ts` puts
  them on the map: what changed is set in place (`RESTYLED`), else only that layer is replaced. New data is `setData`, also on a tick.
- A grouped source holds only the features drawn. The rings of a feature selected or pointed at have a small source of their own.
- `map-groups.ts`: a click on a group zooms or opens the list. `map-rings.ts`: rings that grow once. `map-help.ts`: the list of keys.
