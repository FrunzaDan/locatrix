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

## Amendment (2026-12-04): the "Map keys" help and `?`
Keys named only in `aria-describedby` reach screen reader users, not sighted keyboard users, and the hint on the focused
map has room for a few. So every map now lists all its keys on demand, from one list:
- `MAP_KEYS` (`utils/map-keys.ts`) holds each binding once: the keys, their labels, what they do (help line), a
  sentence (description), an optional short hint, and `rotatableOnly` (turn and tilt: God's Eye only). The key
  handler (`mapKeyAction`), the canvas description (`mapKeysDescription`), the hint and the help all read it, so they
  cannot drift apart; a new key is one entry there.
- A "Keyboard" button under the zoom buttons (a MapLibre control, `aria-expanded`) and `?` on the focused map open
  "Map keys": a non-modal dialog (`role="dialog"`, named by its heading, focus moved into it) listing each key as
  `<kbd>` with what it does. Escape or its close button closes it and returns focus to what opened it (the button or
  the map canvas). `?` is a single character key, so like N / P it acts only while the map has focus (WCAG 2.1.4).
- The canvas description ends with "Question mark lists all the keys." `e2e/map-keys-help.spec.ts` checks both ways in
  and out, and runs axe on the open dialog.

The Explore link (`dataset`, `indicator`, `level`, `period`, `place`) is not a keyboard concern and is not decided
here: a place selected from the keyboard (Enter, N / P) goes into it like any other selection (angular-frontend note).
