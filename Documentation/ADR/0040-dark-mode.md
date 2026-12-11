# ADR-0040: Dark mode (light and dark themes, colours drawn per theme)

**Status:** Accepted (owner, 2026-12-04: follow the system, with a System / Light / Dark switch in `localStorage`;
print always light; PNGs and `/embed/map` follow the page, the embed also takes `theme=`). Builds on ADR-0010, ADR-0015.

## Context
The app was light only; its darkest rating steps are 1.3–2.8:1 on a dark surface (#191919). Colours reach the screen
through CSS tokens, canvas libraries (MapLibre, ECharts) and SVG. A class per theme with every token twice, and dark
scales built in every page, were rejected.

## Decision
- **`color-scheme` drives CSS**: the M3 theme as `theme-type: color-scheme`, every `--lx-*` colour a `light-dark()`
  pair, `data-theme` on `<html>` set before first paint; `@media print` forces light.
- **`ThemeService`**: `system | light | dark` in `localStorage` `lx-theme`; embed `theme=` overrides (never stored).
- **Drawing code** reads `COLOR_THEME`; scales stay in light colours and `themedColor(color, theme)` maps each palette
  colour to one dark counterpart.
- **Palette**: dark sets selected, not flipped; every rating step ≥ 3.2:1 on #191919; no-data grey #5f5f5f.
- **Map**: layers re-coloured in place; the self-hosted basemap uses dark flavors (`white` → `black`, `light` →
  `dark`). **Charts** use `lx-light` / `lx-dark` themes.

## Consequences
+ One attribute switches every CSS colour; pages and their scales are unchanged.
− A hex not in the palette is never mapped; the OpenFreeMap fallback basemap stays light.
