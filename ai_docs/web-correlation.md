# Web: correlation (2D/3D), examples and the gallery

## What it is

The Analytics correlation tabs: `lx-correlation-panel`, the examples and the gallery. URL, Compare, links and
downloads: [web-analytics](web-analytics.md).

## How it works

- Correlation examples: published data (ADR-0063), `Countries/RO/Content/correlations.json` → `content/<CC>.examples.json`,
  read by `ContentStore.correlationTemplates` (`loadExamples()` when a tab opens); `features/analytics/correlation/correlation-templates.ts`: links (`routerLink`,
  `queryParamsHandling: merge`, `replaceUrl`) that set `x/xperiod/y/yperiod/level`; hidden when the catalog lacks a dataset,
  indicator, period or level. The "What to look for" box shows while the resolved view equals an example (also from a
  shared link). Texts ask and point, never state a result or a number; `e2e/correlation-templates.spec.ts` opens each.
  A template with `z` is shown only on the 3D tab, one without only on the 2D tab. Each has a `theme` (`CORRELATION_THEMES`, in the contract;
  `ContentStepTests` checks ≥ 2 per theme, `line` ⇔ `two-sources`, no view twice, no coefficient in a text). Sensitive
  ones (justice, civic; ADR-0048) carry caveats: what is reported/recorded, where it is counted, places not people. A new
  example is first checked on the published observations (scratch script: n ≥ 20 UATs or 30 counties, r and ρ).
  Wave 13: `yFrom` opens Y as a % change from that period (`yfrom=`; only if the period is in Y's dataset);
  `line: 'identity'` = "same thing, two sources": 45° line y = x (`scatter-chart` `identity`), no trend line, R² or "linear
  association" (ADR-0042); `readAgreement`/`agreementSentences`: places on, above, below, both periods. The flag comes from
  the matching example (`activeTemplate`), never the URL. Texts: area `templates`.
- Correlation (2D) / (3D) (ADR-0028): one `lx-correlation-panel` in `mode="2d"|"3d"` (its services and children: `correlation-panel/README.md`). "Reading this chart" sentences
  come from `features/analytics/correlation/correlation-reading.ts` (`readCorrelation`: trend step, R², ρ vs r, influential place, outliers
  named on the chart, crowded axis; `readThreeWay`: partial r, R² with Z, `threeWayEffect`). 3D chart
  `charts/scatter3d-chart` uses echarts-gl via `charts/echarts-gl-setup.ts` (dist bundle on the CommonJS
  `echarts/dist/echarts.js`, its own `provideEchartsCore`, lazy chunk, `types/echarts-gl.d.ts`); no WebGL → message.
  Options (texts in `correlation-panel/correlation-texts.ts`, rules in `features/analytics/correlation/correlation-options.ts`): an axis shows a
  % change between two periods computed in the browser (ADR-0030, `shared/analytics/computed-values.ts`): "(computed)" in label,
  table, reading and CSV (inputs as columns, formula, flags of both ends), places with a missing end or a base ≤ 0
  left out and counted. Log axis only when every plotted value > 0 (else disabled with the count); r, R², trend and
  reading are then of log10 (said in the reading), ρ unchanged. Lag (2D, both datasets annual, no % change): Y = X + k
  years, |k| ≤ `MAX_LAG` (10), table of r/ρ/n per k. Dot size (2D): area ∝ population (`populationIndicator`: concepts, ranked as
  `populationsAt` for X's period), key, unsized places dashed and counted. Examples clear `from`/`lag`.
- Examples gallery and cases (analytics wave, area `analyticsUx`): `lx-correlation-gallery` (search folded with `fold()`, `<mark>`s,
  theme chips with counts, badges; `features/analytics/correlation/correlation-gallery.ts`), the panel's stepper (Previous/Next/Surprise me in the filtered
  list, ↑/↓ on a card, polite "Example 3 of 12"); a pick is marked at once, the link applied after the paint. The case box slides
  by direction; the 2D chart is held while the next case loads, then dots move (`UniversalTransition`, `groupId` = place id).
  Under the chart, places furthest above/below the trend (`features/analytics/correlation/correlation-extremes.ts`); sensitive: only the chart's ≥ 2 SD outliers, A–Z.
- UX wave 2 (A): the gallery folds open and closed itself (`features/analytics/correlation/correlation-icons.ts` `foldStep`: closed/open/closing;
  the summary press cancels the native toggle; body in a grid-rows `.fold`, kept drawn and `inert` while closing until
  `transitionend`, fallback re-armed on `transitionrun`); `CorrelationGalleryMemory` keeps open/search/theme across 2D and
  3D (drawn at once on a switch). Theme icons `themeIcon()` (theme → catalog category, two sources `compare_arrows`);
  cards show each axis's `categoryIcon`. `lx-correlation-stat`: r, partial r, R², ρ, n as chips; r on a neutral −1..+1
  scale (`coefficientPercent`). The 3D chart turns a quarter once per app load (`shared/charts/correlation-turn.ts`, echarts-gl
  orbit control via private `_componentsViews`/`_control`: no turn if missing), stopped by any input; not under reduced motion.
- Wave 19 (R, area `residuals`): "Above or below the trend" (2D, not two sources) is `lx-correlation-residuals`, a
  `<details>` that loads nothing until opened: a map of the level's places by standardised distance from the chart's own
  fit (`features/analytics/correlation/correlation-residuals.ts`: plotted values, log-aware; classes ±0.5/1/2 SD; with a direction on Y better /
  worse than the trend predicts in rating colours, else above / below in greens / yellows), a legend in words (the map's
  own is off; tooltip via `describePlace`, so no rank keys), a table and CSV (place, X, Y, expected Y, difference, SD;
  credits from the panel's `creditNotes`). Levels without boundaries: table only. Sensitive X or Y: only the reading's
  named ≥ 2 SD places are coloured and listed, A–Z, no SD column. Paradox check (2D and 3D): `withinGroupR` (`stats.ts`)
  inside each parent place (`parentLevelOf`/`ancestorAt`, groups ≥ `MIN_GROUP_SIZE` 8), `readWithinGroups`: chip "Same
  sign in 18 of 21 counties" when |r| ≥ 0.1 and ≥ 2 groups; one reading sentence only when most groups have the
  opposite sign; each group's r in the chart's CSV. Specs: `correlation-residuals.component.spec.ts`, `e2e/correlation-residuals.spec.ts`.
- Pick out places (2026-12-10, ADR-0080 amendment, `correlation/linked/`, area `linkedMap`): 2D only; a box drawn on
  the chart (`lx-scatter-chart` `boxing`/`boxed`, own overlay + `convertToPixel`; Shift adds), above/below the trend
  (`residualsFromTrend`), highest fifth on X/Y; `selected` fades the other dots; names A–Z, medians picked vs all; a
  map on demand (blue/grey), a click toggles a place. Kept across indicators, reset by the level; off for sensitive.
- Hover (2026-12-10): dots show the shared hover card (two bars, `positions` off for sensitive); the colour key's
  sides (`dotGroups`, by colour class verdict) bring out their dots via `lx-scatter-chart` `focus`; the residual and
  linked maps' legends (`lx-swatch-legend`) dim the other places and count theirs.
- Wave 19 (Q): theme `hard-questions` („Întrebări dificile”, icon `help` via `THEME_OWN_ICONS`), 11 examples (7 2D, 4 3D
  with a control as Z: money vs need, doctors vs age, hospital distance vs infant mortality, old cars, domestic
  violence, turnout vs transfers, exams vs GDP and pupils per teacher); pointed titles, each with a "places, not
  people" caveat (unit spec). Money totals (PNDL, Saligny) per inhabitant live in the Groups tab, not here.
- Wave 24 (W): 12 business examples (90 in all; theme `economy`, 2 two-source with the 45° line: INS vs MF employees
  per 1,000 at UAT and county); every one using turnover or employees says seat ≠ place of activity.
- Wave 20b (A3): matrix sub-view of the 2D tab (`?cview=matrix&mcat=&mind=&mlevel=&mperiod=`): ≤ 12 axis candidates, Spearman
  ρ and n per pair from n ≥ 10 (`shared/analytics/rank-matrix.ts`), `isForbiddenPair` cells "×" with the reason, blue/orange by
  sign (never better/worse), `links.json` pairs marked, a cell opens the 2D chart; HTML table, CSV; `correlation/matrix/`.
