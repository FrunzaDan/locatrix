# ADR 0109: Things on the map are shown by their icons

- Status: accepted (owner, 2026-12-23)
- Builds on: ADR-0013 (overlays), ADR-0050 (live layers), ADR-0051 and ADR-0074 (scheduled vehicles), ADR-0082 (icon tables), ADR-0095
  (colour standard)

## Context

Every point on the map was the same dot: a hospital, a pharmacy, a tram stop and a moving train differed only by colour. Lists showed
the icon of the layer's category, so a petrol station had a bus beside it.

## Options

- A sprite sheet beside the basemap's: a second copy of the icons, built and hosted apart, that can disagree with the page's.
- HTML markers: free styling, but thousands of points become thousands of elements.
- **The app's icon table drawn as map images when the map asks for them** (chosen): one source for map, legend, lists and cards.

## Decision

1. **The colour stays on the disc; the icon is drawn in it.** What a colour says does not change. The icon's ink is the surface colour
   where it has a contrast of 3:1 on the disc, else the text colour (`glyphInk`).
2. **Far out a point is a dot; closer in it grows by a constant and shows its icon.** The constant keeps the order of sizes. The more
   points a layer draws, the closer the map must be (`iconZoomFor`), except where overlapping points are grouped (7).
3. **What a thing looks like is decided in one place:** the catalog's `style.icon` / `categories[].icon`, else the table `THING_ICONS`
   (`shared/indicators/thing-icons.ts`), keyed by plain words for things found in the layer's id or its category values, never by a
   country's or a dataset's id. An id that names two things gives none: a plain dot, never a guess. A name the app lacks is ignored.
4. **A scheduled vehicle has an arrow** towards its next published stop, along the dashed line already drawn. It is a direction between
   two stops, not a measured heading, and "scheduled, not live" stays.
5. **Icons come only from the pinned Material Symbols package**, copied by `npm run icons:add -- <name>`.
6. **Motion stays decoration** (off under reduced motion): one ring when a point is selected; vehicles move only with the clock.
   A tiled point rings where it was picked, or, chosen from a link, once a drawn tile holds it: the app has no other position for it.

Added on 2026-12-23, after an independent review and the owner's refinements:

7. **Points that would overlap are drawn as one marker with their count** (`MapFeatureLayer.group`, MapLibre's clustering). By default
   for a layer read from a file with 30 points or more that have an icon (300 as plain dots); no layer needs code for it. The source
   gets only the features drawn, so a count is always the number of points it stands for, written in full. One kind keeps its colour;
   several kinds take a neutral ink (`MAP_INK.line`), never a colour that stands for a value. A click zooms to where the group splits;
   points too near for that (closer than zoom 18 would part, or at one place) are listed, and each can be chosen. Not grouped: vehicles,
   points whose size, colour or opacity is a value of their own (one marker cannot show several values), and tiled layers (a tile knows
   only its own points). There one icon is drawn where several overlap, that of the kind whose disc is on top; among points of one kind
   it can be the icon of the disc below.
8. **Kinds switched off** (`hidden`) leave the discs, icons, rings and counts by one rule, on the map and in the lists (`layerTest`).
9. **Icons along lines** stand upright on a small disc in the line's colour, about 360 px apart, below the place names, which win.
10. **A list and the map point at each other** (`pointedFeature`, `featurePointed`): a soft still ring, at the point's own position also
    when it is inside a group. No card, no camera move; touch points at nothing.
11. **Counts are images, like the icons**: the map without a basemap has no font, and basemaps differ in which they have.
12. **A downloaded image is the map as it was, explained.** The picture waits until the icons and counts asked for are drawn. Its
    footer has the marks of every layer drawn (`ImageFooter.layers`), painted by the code that paints them on the map
    (`marker-canvas.ts`), without the kinds switched off and the layers whose tiles start closer in. It gives the timetable's date
    and time for scheduled vehicles, and says what a number stands for.

## Consequences

- A new layer has its icon without code when its id or categories use a known word, or when its spec names one.
- Close in, the circles of a sized layer are wider than its legend's by the same constant; the legend says so.
- A list of thousands of points becomes about two hundred markers on the whole country, so several large layers stay quick.
- Rings are drawn from a small source of their own (`lx-marks-…`): pointing down a list does not make the map read a layer again.
- An icon declared in a spec shows after the layer is rebuilt; until then the table answers.
