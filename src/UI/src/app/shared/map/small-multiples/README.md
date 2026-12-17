# Small maps (`lx-small-map`, ADR-0079)

One boundary file drawn as plain SVG paths, so a page can show several maps of the same places without one WebGL
map each. Generic: it knows no category, level or country.

- No value or a coverage gap (`scale.gap`): no-data grey.
- Accessibility: the SVG is `aria-hidden`; a visually hidden list of places by name with values is the one tab stop.
- Motion only under `prefers-reduced-motion: no-preference`.
