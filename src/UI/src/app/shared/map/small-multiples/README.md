# Small maps (small multiples)

`lx-small-map` (`small-map.component.*`, pure helpers in `small-map.ts`; UX wave 3, ADR-0079): one boundary file drawn
as plain SVG paths, so a page can show several maps of the same places without one MapLibre (WebGL) map each.
Generic: it knows no category, level or country. Used by the category page (`features/category/key-maps/`) and the place page's Around tab
(`features/place/inside-maps/`); meant for
wave 4's municipalities of a county too.

## API

- Inputs: `features` (the `BoundaryFeature`s, each with `id` and `name`), `values` (feature id → value), `scale`
  (`ColorScale`, e.g. `indicatorScale`; null: all grey), `format` (value → text), `label` (accessible name of the list),
  `linkOf` (id → `AppLink`; null: places are not links), `selected` (a feature drawn outlined).
- Output: `pick` (feature id) on a click; with `linkOf` the map also navigates there.
- Lay several out with CSS grid; the drawing scales to its box (`viewBox`, width 320 units, height from the shapes).

## How it works

- `layoutShapes`: equirectangular, longitude shrunk by the cosine of the middle latitude, north up; rounded to 0.1
  unit, points closer than 1.2 units (under 0.4 % of the width) to the last kept dropped (`thin`). Romanian counties:
  21,336 points in, about 6,400 kept, about 70 kB of path text. `cachedLayout` projects one features array once (a
  WeakMap), so six maps of a page share the work.
- Fills through `themedColor` (dark theme); no value or a coverage gap (`scale.gap`): the no-data grey, the gap's label
  in the tooltip. Strokes are the map separator ink.
- Pointer: hover shows a tooltip (name, value) above the shape and outlines it. Keyboard and screen readers: a visually
  hidden list of the places by name (`ContentStore.byName`) with their values; one tab stop (roving `tabindex`, arrows,
  Home, End: `rovingIndex`); the focused place is outlined with its tooltip and the map gets a focus ring; Enter opens
  its link. The SVG is `aria-hidden`.
- Motion: fills cross-fade on new values and the tooltip fades in, only under `prefers-reduced-motion: no-preference`.
- Messages: area `categoryPage` ("No data", `@@categoryPage.smallMap.noData`).
