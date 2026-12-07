# Web: Analytics, Explore URL, links, downloads, About

## What it is

URL state of Explore and Analytics, compare and correlation (2D/3D), copy link, bad-link notice, downloads with credits, and the About page.

## How it works

- "Copy link" (`lx-copy-link`, CDK `Clipboard` + snackbar): copies `location.href` (the view is all in the query) on
  Explore, God's Eye (panel, table, collapsed buttons), Analytics and a dataset; confirms by snackbar (silent) and its
  own live region; if the copy is refused, shows the link selected in a read-only field.
- Explore URL (`shared/url/explore-url-state.ts`): `?dataset=&indicator=&level=` (shown level) `&period=&place=`; rewritten
  in place (merge, `replaceUrl`) once `ready()` (catalog, places, the indicator's outline and values), also on opening.
- Analytics URL (`features/analytics/analytics-url-state.ts`): `?tab=compare|correlation|correlation3d&indicator=<ds>/<ind>&places=<id>,…` (≤ 6;
  `places=` = none) `&x=&xperiod=&y=&yperiod=&level=` (+ `&z=&zperiod=` on the 3D tab; the 2D tab passes them through),
  matrix `cview=matrix&mcat=&mind=&mlevel=&mperiod=` (2D tab, [web-correlation](web-correlation.md)), Gaps `tab=gaps&gapind=…` ([web-gaps](web-gaps.md), `@defer`red chunk), options `xfrom`/`yfrom`/`zfrom` (start of a % change), `logx`/`logy`/`logz=1`, 2D-only `lag=<k>` and `size=1` (each tab
  passes the other's through; `CorrelationView` = `CorrelationUrlState` + `CorrelationOptions`). Correlation levels: every
  catalog level with ≥ 3 places that both indicators have, boundaries or not (coarsest by default, toggle for the others;
  never a hard-coded `'nuts3'`). The page owns the URL (`replaceUrl`); each panel resolves its params and
  reports `{state, notices, query}` (a report for older params is ignored). Bad values fall back with a dismissible notice.
- Correlation (2D/3D), its examples, options and the gallery: [web-correlation](web-correlation.md).
- Wave 19 tabs (each panel owns its keys' parsing; the page binds them): Groups `?tab=groups&gind=&gperiod=&glevel=&gby=&gbyperiod=&gvalues=capita&gwithin=1`
  ([web-groups](web-groups.md)); Links found `?tab=links&llevel=&lcat=&lsurvive=1&lwithin=1&lsort=rho|partial|n`
  (`lx-links-panel`, `features/analytics/links/links.ts`: verdicts holds/weakens/vanishes/flips per control, filters, sorts, `correlationLink`;
  reads `links.json`, [analytics-links](analytics-links.md)); rows show computed chips only, never a finding sentence;
  each opens Correlation 2D, or 3D with the control as Z.
- Value views, the period player, PNG downloads, `/embed/map`: see [web-views](web-views.md) (wave 11).
- Bad-link notice (`lx-link-notice`, "Parts of this link could not be used.") on Analytics, Explore and God's Eye: each
  page says in words which parameter it could not use and what it shows instead. Explore and God's Eye judge the
  opening link once (`checkLink()`), when `ready()`, before they rewrite the URL; the notice stays until dismissed.
- Downloads carry credits (`core/data/download-credits.ts`): per dataset/overlay/boundary level its own licence or "each
  source's licence applies", each source once (attribution, licence), computed-value notes, `dataDisclaimer()` (same
  text as `lx-data-disclaimer`). CSV: table first (header on line 1), then note rows `#,<text>` (`toCsv(…, notes)`;
  `comment='#'` drops them). Past Excel's `EXCEL_MAX_ROWS` (`csvSize`/`csvParts`) the dataset page warns by the CSV
  button and offers parts that each keep the notes; `downloadCsv` splits any other such CSV (ADR-0025 amendment).
  JSON/GeoJSON: top-level `attribution`, `licence`, `sources`, `contents`, `disclaimer`. God's Eye's overlay link fetches the layer and adds them (its `href` stays the published file).
- About and methodology (`/about`, `features/about`, roadmap D9): every list from the catalog via `features/about/methodology.ts`
  (flags, directions, formulas, derived levels, own licences, sources); privacy = provenance notes matching `about.page.privacyTerms`
  (English + build language; the catalog has no suppression field). `lx-data-disclaimer` links to it (`[aboutLink]="false"` there).
- Sources and links (UX wave, ADR-0056): Explore's side panel, entity panel and tables, Compare and each Correlation axis show
  `lx-source-chip` (sources + dataset page). `lx-open-in` (`shared/ui/open-in`) links the indicator to God's Eye, Compare and its
  dataset page via `app-links.ts`; table names get a "Place page" arrow (`geo-value-table [placeLinks]`), Compare's column heads and
  Correlation's table names link to `/places/<id>`. A place with no value suggests the latest other period it has
  (`features/explore/entity-panel/other-period.ts`, from its own published series, only a period the page offers).
- UX wave 2 (C): tab content slides from the side travelled (`features/analytics/compare/compare-motion.ts` `tabTravel`); the 3D tab has
  `view_in_ar`. Compare rows stagger; the rank table shows a grey step arrow against the previous ranked period
  (`rankSteps`; direction only, with words); the compared indicator's category icon and name sit above its source chip.
