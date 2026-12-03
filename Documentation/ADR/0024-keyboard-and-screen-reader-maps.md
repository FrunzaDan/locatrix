# ADR-0024: Keyboard and screen reader use of the maps (WCAG 2.2 AA)

**Status:** Accepted (2026-12-03; within the owner's "accessibility pass" task, status.md next task #3)

## Context
The maps (Explore, God's Eye) were mouse-only: the container was `role="img"` (which hid MapLibre's focusable canvas
from assistive technology), places and stations could only be clicked, and values, flags and better/worse were in
hover tooltips. Explore had a table under the map; God's Eye had none. WCAG 2.1.1 (keyboard), 1.1.1 (text
alternative), 1.3.1, 1.4.13 (content on hover or focus), 2.4.7 / 2.4.11 (focus visible / not obscured) and 4.1.3
(status messages) apply.

## Options
1. Keep the canvas, add keys on top of MapLibre's handler (arrows pan, + / − zoom), and table alternatives.
2. Draw an off-screen list of every place as focusable elements (3,181 municipalities: a long tab order and DOM).
3. Tables only, the map `aria-hidden`.

## Decision
Option 1, in the shared `lx-choropleth-map` (no new dependency):
- The canvas is the map's one tab stop: `role="application"`, `aria-roledescription="map"`, named by the page's
  `ariaLabel`, its keys in `aria-describedby`. MapLibre's keyboard handler stays on (and honours reduced motion).
- Enter / Space select the point or place under a centre mark (as a click there); N / P move to the next / previous
  place in rank order (rank 1 = best for an indicator with a `direction`, else the highest, like the tables), then
  places without a value by name; the page selects and frames it (`placeRequested`). Single letters only act while
  the map has focus (WCAG 2.1.4).
- While the map has focus from the keyboard: a two-tone focus frame, the centre mark, the keys, and the hover tooltip
  of what is under the mark (hover equivalent). A polite live region says what is at the centre after a keyboard move
  and which place was selected, with its value, flag, better/worse and rank in words.
- Table alternatives: Explore's ranking table and God's Eye's new "Show as table" view (the filled level's places, and
  each active overlay's features with the properties its tooltips show) say better/worse in words with an icon, and
  each row's name is a button. A tiled overlay (never downloaded) offers its GeoJSON instead of a table.

## Consequences
+ Every place, value and station the map shows can be reached and selected without a mouse.
− `role="application"` makes screen readers pass all keys to the map while it has focus; the description names them.
− In bivariate mode the God's Eye table lists the first indicator only, and N / P go by name (values are cells).
