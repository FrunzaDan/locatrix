# ADR-0024: Keyboard and screen reader use of the maps (WCAG 2.2 AA)

**Status:** Accepted (2026-12-03)

## Context
The maps were mouse-only: the container was `role="img"`, places could only be clicked, values and verdicts were in
hover tooltips. WCAG 2.1.1, 1.1.1, 1.3.1, 1.4.13, 2.4.7/2.4.11 and 4.1.3 apply. An off-screen list of 3,181 focusable
places, or tables only with the map hidden, were rejected.

## Decision
In the shared choropleth map component (no new dependency):
- The canvas is one tab stop: `role="application"`, `aria-roledescription="map"`, keys in `aria-describedby`.
  MapLibre's keyboard handler stays on.
- Enter / Space select what is under a centre mark; N / P move through places in rank order (ADR-0015). Single-letter
  keys act only while the map has focus (WCAG 2.1.4).
- Keyboard focus shows a focus frame, the centre mark and the tooltip; a polite live region announces the place, value,
  flag, verdict and rank in words.
- Table alternatives (Explore's ranking table, "Show as table" on the map views) say better/worse in words.

## Consequences
+ Every place, value and station can be reached and selected without a mouse.
− `role="application"` passes all keys to the map while focused; the description names them.

## Amendments
- **2026-12-04, "Map keys" help and `?`.** One list, `MAP_KEYS` (`map-keys.ts`), drives the key handler, the
  description, the hint and the help. A "Keyboard" map control and `?` open a non-modal "Map keys" dialog; Escape
  returns focus. Checked by `e2e/map-keys-help.spec.ts` with axe.
