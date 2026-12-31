# Web: correlation (2D/3D), examples, gallery, residuals

Read when: you change the 2D or 3D correlation, its examples or residuals.
Last verified: 2026-12-31, 6a4b0e72 and the uncommitted work

## What it is

The Analytics correlation tabs: one `lx-correlation-panel` in `mode="2d"|"3d"` (ADR-0028; parts:
`features/analytics/correlation/README.md`), its examples, gallery, residual map, matrix and
picking out places. URL keys: [web-analytics](web-analytics.md).

## How it works

- Examples (ADR-0063; `xFrom` and `combine` allowed; voters by age band and sex allowed (owner)): `Countries/RO/Content/correlations.json` → `content/<CC>.examples.<lang>.json`, read by
  `ContentStore.correlationTemplates`; hidden when the catalog lacks an id. Each has a `theme`
  (`CORRELATION_THEMES`); a `z` example shows on 3D only. `ContentStepTests` checks ≥ 2 per theme, no repeated view,
  no coefficient in a text. Texts ask and point, never state a result; sensitive ones carry caveats ("places, not
  people"); turnover or employees examples say seat ≠ activity. Check a new example on published data first
  (n ≥ 20 UATs or 30 counties), and against ADR-0144: not true by definition, no copy of another example, not gone in other years, inside counties or
  with density, wealth and age held; how the present ones were chosen is in `Documentation/Research/18-correlation-review.md`.
- `line: 'identity'` = "same thing, two sources": 45° line, no trend, R² or "association" (ADR-0042).
- Reading (`correlation-reading.ts`): trend, R², ρ vs r, influential place, outliers; 3D: partial r, R² with Z.
  3D chart: echarts-gl in a lazy chunk (`charts/echarts-gl-setup.ts`); no WebGL → message.
- Options (`correlation-options.ts`): % change axes (computed, labelled), log axes (only if all > 0), lag (2D,
  |k| ≤ 10), dot size ∝ population.
- Gallery (`correlation-gallery.ts`): search, theme chips, stepper; dots move between examples (up to `MOVE_MAX_DOTS`, 5000: ECharts stops animating past 2000 by default).
  The list is a dropdown (`analytics/examples-fold.directive.ts`, also on Gaps and Groups): choosing an example or Escape closes it,
  the focus goes to its summary, the example's name is said. ↑/↓ on a card and a click for a new tab keep it open. A click
  outside does not close it: it is in the page's flow, and what was clicked would move.
- Residuals ("Above or below the trend", 2D): a map of standardised distance from the chart's own fit (±0.5/1/2 SD;
  rating colours only with a direction on Y), table, CSV (a percentage Y's difference in "pp", ro "p.p."; "%" only in the ratio mode). Sensitive X or Y: only named ≥ 2 SD places, A–Z.
- Paradox check: r within each parent (groups ≥ 8); chip "Same sign in k of m"; a sentence only when most flip.
- Matrix (`correlation/matrix/`): ≤ 12 indicators, Spearman ρ from n ≥ 10, forbidden pairs "×", green/yellow by
  sign (never better/worse), a cell opens 2D.
- Coverage gaps are left out of the matrix's ρ and n, as in 2D. An empty `mcat=` or `mind=` means none chosen; a missing one, the default.
- 2D and 3D open at a level where each indicator itself has values, not only its dataset.
- Pick out places (2D, `correlation/linked/`): box, above/below trend, top fifth; a linked map; off for sensitive.
  `cplace=<geo id>` (ADR-0118) picks out one place from a link; dropped once cleared or not on the chart.
- Hover: dots show the shared hover card (2D and 3D; 3D `cardOf3d`, no position bars when any axis is sensitive); the
  colour key's sides focus their dots.
- Names (ADR-0081): `label-order.ts` orders the places (reading's places, ends of each axis, most set apart; sensitive:
  the reading's only) → `CorrelationChart.labelOrder`. 2D: `shared/charts/label-placement.ts` (`placeLabels`) after
  each settled render and on resize: a name only inside the plot, covering no name or dot, ≤ 1 per 9,000 px² (≤ 40);
  the reading's places always, in bold; halo in the surface colour. 3D (`label-pick-3d.ts`): ≤ 5 names (3 under
  600 px) ≥ 0.18 apart in the unit box; hover label = name. 3D axis names are an HTML key under the chart (Across /
  Up / Depth; echarts-gl writes X/Y/Z for an empty name, so it is ' '); the image footer repeats the key.
- Controls: one column per axis (indicator, period, mode and log, source chip); selects wrap instead of cutting.
- Computed axes (ADR-0092): any axis may be A − B (one unit), A ÷ B or A as % of B, B of the same level
  (`xop/xwith/xwithperiod`, `y…`, `z…`); `axis-combine.ts` (pure), `correlation-combine.ts`. `xBase()` is the axis's own
  indicator, `xOption()` what it shows (formula name, strictest sensitivity, no direction). B pickers refuse forbidden
  pairs; a place lacking A or B has none, B = 0 none for over/share (said under the axis, CSV and image notes); % change
  and log work on the combined values; lag off.
- A − B of two percentages is in percentage points.
- "How sure is this pattern?" (2D, under the reading): `lx-evidence-ladder` from `CorrelationReading.evidence`, with the
  level's relations context file and the two sides' earlier files (cached); not for the identity line, categorical axes or 3D. See [evidence](evidence.md).
