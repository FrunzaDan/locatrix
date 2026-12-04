# ADR-0040: Dark mode (light and dark themes, colours drawn per theme)

**Status:** Accepted (2026-12-04, wave 12 agent K; owner, plan 04g question 3: follow the system, with a System /
Light / Dark switch remembered in `localStorage`; print always light; PNGs and `/embed/map` follow the page, the embed
also takes `theme=`). Builds on ADR-0010 (Material 3) and ADR-0015 (better/worse colours).

## Context
- The app was light only: one M3 theme (`theme-type: light`), `--lx-*` tokens, hex colours in 15 component styles, and
  `utils/palette.ts` validated on white only. Its darkest rating steps are 1.3–2.8:1 on a dark surface (#191919).
- Colours reach the screen three ways: CSS (tokens), canvas libraries (MapLibre paint, ECharts options, the PNG
  footer) and SVG/inline styles (legends, sparklines, bars). Scales (`utils/color-scale.ts`) are built in the pages.

## Options
1. A class per theme with every token written twice. Rejected: print and the pre-paint state need the same rules again.
2. **`color-scheme` drives everything:** the M3 theme as `theme-type: color-scheme` (every Material token a
   `light-dark()` pair), every `--lx-*` colour a `light-dark()` pair, `data-theme` on `<html>` choosing the scheme. Chosen.
3. Dark scales built by the pages (`ratingArm(…, theme)` in every caller). Rejected for now: pages own their scales and
   two of them belong to other owners each wave; a missed caller would show light colours.
4. **Scales stay in light colours; whatever draws maps each palette colour to its dark counterpart**
   (`themedColor(color, theme)`). Chosen; the functions also take a theme for new code.

## Decision
- **Theme** (`services/theme.service.ts`): choice `system | light | dark` in `localStorage` (`lx-theme`, nothing else);
  the theme drawn follows `prefers-color-scheme` live on System, is light while printing (`print` query and
  `beforeprint`), and an embed overrides it (`theme=light|dark`, else the system's, never stored). Applied as
  `data-theme` on `<html>`; `index.html` sets it from storage (or the embed's parameter) before the first paint; with
  no attribute the page follows the system through `color-scheme: light dark`. `@media print` forces `light`.
- **Ambient theme for drawing code:** `COLOR_THEME` (an `InjectionToken<Signal<ColorTheme>>`, default the service's
  theme): map, charts, legends, the distribution strip, bars, sparklines and the image download read it.
- **Palette** (`utils/palette.ts`): dark sets selected, not flipped. Categorical: the dataviz reference palette's dark
  column. Rating scale, sequential ramps, nature greens: the steps below 3:1 on #191919 lifted in OKLCH lightness (hue
  and order kept, each arm remapped evenly from the neutral or light end); every rating step ≥ 3.2:1, the maps' four
  classes per side ≥ ΔE 7.6 apart. Yellows, the pale lime and the bivariate grid stay (the bivariate "both high" cell is
  2.15:1, relieved by legend, tooltips and table). Grey no data #5f5f5f; chart inks from the reference dark column; map
  inks (background, separator, outline, hatching). `themedColor` maps a light colour to exactly one dark counterpart
  (a scale wins over a categorical slot where one hex is in both); `paletteStyleTokens()` writes `light-dark()` tokens.
- **Map:** colours pass through `themedColor` (feature-state fills, outlines, overlay and feature-layer expressions,
  hatching); a switch re-colours the layers in place (view kept). The self-hosted basemap draws its flavor's dark
  counterpart (`DARK_FLAVOR`: `white` → `black`, `light` → `dark`) from the same archive; the public fallback style stays.
- **Charts:** options built from `chartChrome(theme)`; themes `lx-light` / `lx-dark` registered from the palette; a switch
  rebuilds the options and the ECharts instance.

## Consequences
+ One attribute switches every CSS colour, Material included; print and the first paint need no script of their own.
+ Pages and their scales are unchanged; the main pages (Explore, God's Eye) are dark without touching their code.
− A colour that bypasses the drawing components (a page's own swatch with a palette hex) shows its light value in dark
  until it goes through `themedColor`; a hex that is not in the palette is never mapped.
− Canvas pictures (charts) drawn in dark are redrawn light for print asynchronously: a print dialog opened in dark may
  catch a chart before it is redrawn.
− The public fallback basemap (OpenFreeMap) is light in dark mode.
