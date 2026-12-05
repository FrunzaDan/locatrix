# Web: Analytics, Explore URL, links, downloads, About

## What it is

URL state of Explore and Analytics, compare and correlation (2D/3D), copy link, bad-link notice, downloads with credits, and the About page.

## How it works

- "Copy link" (`lx-copy-link`, CDK `Clipboard` + snackbar): copies `location.href` (the view is all in the query) on
  Explore, God's Eye (panel, table, collapsed buttons), Analytics and a dataset; confirms by snackbar (silent) and its
  own live region; if the copy is refused, shows the link selected in a read-only field.
- Explore URL (`utils/explore-url-state.ts`): `?dataset=&indicator=&level=` (shown level) `&period=&place=`; rewritten
  in place (merge, `replaceUrl`) once `ready()` (catalog, places, the indicator's outline and values), also on opening.
- Analytics URL (`utils/analytics-url-state.ts`): `?tab=compare|correlation|correlation3d&indicator=<ds>/<ind>&places=<id>,…` (≤ 6;
  `places=` = none) `&x=&xperiod=&y=&yperiod=&level=` (+ `&z=&zperiod=` on the 3D tab; the 2D tab passes them through),
  options `xfrom`/`yfrom`/`zfrom` (start of a % change), `logx`/`logy`/`logz=1`, 2D-only `lag=<k>` and `size=1` (each tab
  passes the other's through; `CorrelationView` = `CorrelationUrlState` + `CorrelationOptions`). Correlation levels: every
  catalog level with ≥ 3 places that both indicators have, boundaries or not (coarsest by default, toggle for the others;
  never a hard-coded `'nuts3'`). The page owns the URL (`replaceUrl`); each panel resolves its params and
  reports `{state, notices, query}` (a report for older params is ignored). Bad values fall back with a dismissible notice.
- Correlation examples (`environments/correlation-templates.ts`, `utils/correlation-templates.ts`): links (`routerLink`,
  `queryParamsHandling: merge`, `replaceUrl`) that set `x/xperiod/y/yperiod/level`; hidden when the catalog lacks a dataset,
  indicator, period or level. The "What to look for" box shows while the resolved view equals an example (also from a
  shared link). Texts ask and point, never state a result or a number; `e2e/correlation-templates.spec.ts` opens each.
  A template with `z` is shown only on the 3D tab, one without only on the 2D tab. Each has a `theme` (`CORRELATION_THEMES`;
  the unit spec checks ≥ 2 per theme, `line` ⇔ `two-sources`, no view twice per tab, no coefficient in a text). Sensitive
  ones (justice, civic; ADR-0048) carry caveats: what is reported/recorded, where it is counted, places not people. A new
  example is first checked on the published observations (scratch script: n ≥ 20 UATs or 30 counties, r and ρ).
  Wave 13: `yFrom` opens Y as a % change from that period (`yfrom=`; only if the period is in Y's dataset);
  `line: 'identity'` = "same thing, two sources": 45° line y = x (`scatter-chart` `identity`), no trend line, R² or "linear
  association" (ADR-0042); `readAgreement`/`agreementSentences`: places on, above, below, both periods. The flag comes from
  the matching example (`activeTemplate`), never the URL. Texts: area `templates`.
- Correlation (2D) / (3D) (ADR-0028): one `lx-correlation-panel` in `mode="2d"|"3d"`. "Reading this chart" sentences
  come from `utils/correlation-reading.ts` (`readCorrelation`: trend step, R², ρ vs r, influential place, outliers
  named on the chart, crowded axis; `readThreeWay`: partial r, R² with Z, `threeWayEffect`). 3D chart
  `charts/scatter3d-chart` uses echarts-gl via `charts/echarts-gl-setup.ts` (dist bundle on the CommonJS
  `echarts/dist/echarts.js`, its own `provideEchartsCore`, lazy chunk, `types/echarts-gl.d.ts`); no WebGL → message.
  Options (texts in `correlation-panel/correlation-texts.ts`, rules in `utils/correlation-options.ts`): an axis shows a
  % change between two periods computed in the browser (ADR-0030, `utils/computed-values.ts`): "(computed)" in label,
  table, reading and CSV (inputs as columns, formula, flags of both ends), places with a missing end or a base ≤ 0
  left out and counted. Log axis only when every plotted value > 0 (else disabled with the count); r, R², trend and
  reading are then of log10 (said in the reading), ρ unchanged. Lag (2D, both datasets annual, no % change): Y = X + k
  years, |k| ≤ `MAX_LAG` (10), table of r/ρ/n per k. Dot size (2D): area ∝ population (`countryContent.populationIndicators`,
  first published at the level; year ≤ X's), key, unsized places dashed and counted. Examples clear `from`/`lag`.
- Examples gallery and cases (analytics wave, area `analyticsUx`): `lx-correlation-gallery` (search folded with `fold()`, `<mark>`s,
  theme chips with counts, badges; `utils/correlation-gallery.ts`), the panel's stepper (Previous/Next/Surprise me in the filtered
  list, ↑/↓ on a card, polite "Example 3 of 12"); a pick is marked at once, the link applied after the paint. The case box slides
  by direction; the 2D chart is held while the next case loads, then dots move (`UniversalTransition`, `groupId` = place id).
  Under the chart, places furthest above/below the trend (`utils/correlation-extremes.ts`); sensitive: only the chart's ≥ 2 SD outliers, A–Z.
- Value views, the period player, PNG downloads, `/embed/map`: see [web-views](web-views.md) (wave 11).
- Bad-link notice (`lx-link-notice`, "Parts of this link could not be used.") on Analytics, Explore and God's Eye: each
  page says in words which parameter it could not use and what it shows instead. Explore and God's Eye judge the
  opening link once (`checkLink()`), when `ready()`, before they rewrite the URL; the notice stays until dismissed.
- Downloads carry credits (`utils/download-credits.ts`): per dataset/overlay/boundary level its own licence or "each
  source's licence applies", each source once (attribution, licence), computed-value notes, `dataDisclaimer()` (same
  text as `lx-data-disclaimer`). CSV: table first (header on line 1), then note rows `#,<text>` (`toCsv(…, notes)`;
  `comment='#'` drops them). Past Excel's `EXCEL_MAX_ROWS` (`csvSize`/`csvParts`) the dataset page warns by the CSV
  button and offers parts that each keep the notes; `downloadCsv` splits any other such CSV (ADR-0025 amendment).
  JSON/GeoJSON: top-level `attribution`, `licence`, `sources`, `contents`, `disclaimer`. God's Eye's overlay link fetches the layer and adds them (its `href` stays the published file).
- About and methodology (`/about`, `components/about`, roadmap D9): every list from the catalog via `utils/methodology.ts`
  (flags, directions, formulas, derived levels, own licences, sources); privacy = provenance notes matching `about.page.privacyTerms`
  (English + build language; the catalog has no suppression field). `lx-data-disclaimer` links to it (`[aboutLink]="false"` there).
- Sources and links (UX wave, ADR-0056): Explore's side panel, entity panel and tables, Compare and each Correlation axis show
  `lx-source-chip` (sources + dataset page). `lx-open-in` (`components/open-in`) links the indicator to God's Eye, Compare and its
  dataset page via `app-links.ts`; table names get a "Place page" arrow (`geo-value-table [placeLinks]`), Compare's column heads and
  Correlation's table names link to `/places/<id>`. A place with no value suggests the latest other period it has
  (`utils/other-period.ts`, from its own published series, only a period the page offers).
