# Small maps (`lx-small-map`, ADR-0079)

One boundary file drawn as plain SVG paths, so a page can show several maps of the same places without one WebGL
map each. Generic: it knows no category, level or country. Used by the category page's key maps, the place page's
Around tab and the Find map.

- Inputs: `features` (`BoundaryFeature`s with `id` and `name`), `values` (id → value), `scale` (`ColorScale`; null:
  all grey), `format`, `label` (accessible name), `linkOf` (id → `AppLink`; null: not links), `selected`.
  Output: `pick` (id) on a click; with `linkOf` it also navigates.
- Lay several out with CSS grid; the drawing scales to its box (`viewBox` 320 units wide).
- `layoutShapes` (`small-map.ts`): equirectangular, longitude shrunk by cos(middle latitude); points closer than
  1.2 units to the last kept are dropped (Romanian counties: 21,336 points in, about 6,400 kept, about 70 kB of path
  text). `cachedLayout` projects one features array once (WeakMap), so a page's maps share the work.
- No value or a coverage gap (`scale.gap`): no-data grey, the gap's label in the tooltip.
- Accessibility: the SVG is `aria-hidden`; a visually hidden list of places by name with values is the one tab stop
  (roving `tabindex`); the focused place is outlined; Enter opens its link.
- Motion only under `prefers-reduced-motion: no-preference`. Message area `categoryPage`.
