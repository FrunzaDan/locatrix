# Web: correlation (2D/3D), examples, gallery, residuals

## What it is

The Analytics correlation tabs: one `lx-correlation-panel` in `mode="2d"|"3d"` (ADR-0028; parts:
`features/analytics/correlation/README.md`), its examples, gallery, residual map, matrix and
picking out places. URL keys: [web-analytics](web-analytics.md).

## How it works

- Examples (ADR-0063; 155 since the analytics wave, 27 hard questions; voters by age band and sex allowed (owner 2026-12-11)): `Countries/RO/Content/correlations.json` → `content/<CC>.examples.<lang>.json`, read by
  `ContentStore.correlationTemplates`; hidden when the catalog lacks an id. Each has a `theme`
  (`CORRELATION_THEMES`); a `z` example shows on 3D only. `ContentStepTests` checks ≥ 2 per theme, no repeated view,
  no coefficient in a text. Texts ask and point, never state a result; sensitive ones carry caveats ("places, not
  people"); turnover or employees examples say seat ≠ activity. Check a new example on published data first
  (n ≥ 20 UATs or 30 counties).
- `line: 'identity'` = "same thing, two sources": 45° line, no trend, R² or "association" (ADR-0042).
- Reading (`correlation-reading.ts`): trend, R², ρ vs r, influential place, outliers; 3D: partial r, R² with Z.
  3D chart: echarts-gl in a lazy chunk (`charts/echarts-gl-setup.ts`); no WebGL → message.
- Options (`correlation-options.ts`): % change axes (computed, labelled), log axes (only if all > 0), lag (2D,
  |k| ≤ 10), dot size ∝ population.
- Gallery (`correlation-gallery.ts`): search, theme chips, stepper; dots move between examples (up to `MOVE_MAX_DOTS`, 5000: ECharts stops animating past 2000 by default).
- Residuals ("Above or below the trend", 2D): a map of standardised distance from the chart's own fit (±0.5/1/2 SD;
  rating colours only with a direction on Y), table, CSV (a percentage Y's difference in "pp", ro "p.p."; "%" only in the ratio mode). Sensitive X or Y: only named ≥ 2 SD places, A–Z.
- Paradox check: r within each parent (groups ≥ 8); chip "Same sign in k of m"; a sentence only when most flip.
- Matrix (`correlation/matrix/`): ≤ 12 indicators, Spearman ρ from n ≥ 10, forbidden pairs "×", blue/orange by
  sign (never better/worse), a cell opens 2D.
- Pick out places (2D, `correlation/linked/`): box, above/below trend, top fifth; a linked map; off for sensitive.
- Hover: dots show the shared hover card (2D and 3D; 3D `cardOf3d`, no position bars when any axis is sensitive); the
  colour key's sides focus their dots.
- Names (ADR-0081): `label-order.ts` orders the places (reading's places, ends of each axis, most set apart; sensitive:
  the reading's only) → `CorrelationChart.labelOrder`. 2D: `shared/charts/label-placement.ts` (`placeLabels`) after
  each settled render and on resize: a name only inside the plot, covering no name or dot, ≤ 1 per 9,000 px² (≤ 40);
  the reading's places always, in bold; halo in the surface colour. 3D (`label-pick-3d.ts`): ≤ 5 names (3 under
  600 px) ≥ 0.18 apart in the unit box; hover label = name. 3D axis names are an HTML key under the chart (Across /
  Up / Depth; echarts-gl writes X/Y/Z for an empty name, so it is ' '); the image footer repeats the key.
- Controls: one column per axis (indicator, period, mode and log, source chip); selects wrap instead of cutting.
