# Web: Analytics, Explore URL, links, downloads, About

Read when: you change Explore or Analytics URLs, tabs, Links found, downloads or About.
Last verified: 2026-12-31, 6a4b0e72 and the uncommitted work

## What it is

URL state of Explore and Analytics, the Analytics tabs, copy link, bad-link notices, downloads with credits, About.

## How it works

- Explore URL (`shared/url/explore-url-state.ts`): `dataset`, `indicator`, `level`, `period`, `place`, `category`, `draw=people` (circles, ADR-0134),
  `tab`; rewritten in place once `ready()`.
- Explore's and the embedded map's level (`shared/map/map-levels.ts`, `chooseMapLevel`): the link's or the switch's
  stays, even where the indicator is empty (said under the filters, with a button to a level that has values);
  otherwise the default among the levels where the **indicator** has values (its dataset may have more), read from
  the outline. Until that has loaded no boundaries are fetched. The picker lists municipality-only datasets too.
- Analytics URL (`features/analytics/analytics-url-state.ts`): `tab=compare|correlation|correlation3d|groups|links|distance|gaps|clusters|standouts|relations`.
  Each panel parses its own keys and reports `{state, notices, query}`; the page owns the URL (`replaceUrl`).
  Correlation `x/xperiod/y/yperiod/level` (+ `z` on 3D), `cplace` (2D), `xfrom`, `logx`, `lag`, `size`, matrix `cview=matrix…`
  ([web-correlation](web-correlation.md)); Groups `g*` ([web-groups](web-groups.md)); Distance `di*` ([web-distance](web-distance.md)); Gaps `gap*`
  ([web-gaps](web-gaps.md)); Links found `l*`; Clusters `cl*`
  ([web-clusters](web-clusters.md)); Stand-outs `so*` ([web-standouts](web-standouts.md)); Relations `r*` ([web-relations](web-relations.md)).
- A page that writes its address on its own once data has loaded (Analytics, Explore, God's Eye) writes nothing while
  `leavingPage()` (`shared/url/leaving-page.ts`): the write would cancel Back and replace the entry gone back to.
- Into the tabs: `lx-analytics-links` (Explore's side panel, a value's details; ADR-0125), one question per tab that can show the figure.
  Which can: `shared/analytics/analytics-questions.ts`, used by the tabs' pickers too; never filter in only one of them.
- Links found (`features/analytics/links/`): reads `links.json` ([analytics-links](../pipeline/analytics-links.md)); verdicts
  per control (holds/weakens/vanishes/flips); computed chips only, never a finding sentence; a row opens 2D or 3D. Change chips (ADR-0088): "Changes
  <from>→<to>: ρ, n" and a verdict (moves together: same sign, |ρ| ≥ 0.2; not in changes: |ρ| < 0.2; opposite);
  filter `lchange=1`; "Open the changes" opens 2D with `xfrom`/`yfrom`; CSV `change_*` columns.
- Place names on every page (lists, chart labels, sentences, what a map says) come from `PlaceNames.name(id)`
  (`shared/geography/place-names.ts`): a name used twice in its level gets its parent ("Albești, Botoșani"), others stay
  bare. Bare on purpose: a name with its parent beside it (heads, cards, a table's detail line), a list inside one parent,
  and CSV rows, which have the id. Tests: `withSameNames()` (`testing/same-names.ts`).
- Bad-link notice (`lx-link-notice`): each page says which parameter it could not use and what it shows instead.
- Explore without an indicator in its link opens on the first figure the country features (rankings, then key figures), once the content has
  arrived; without content on the first one offered.
- Lists of examples (every tab but Links found) close on a choice and on Escape (`features/analytics/examples-fold.directive.ts`); the question
  chosen in Correlation stands right under its list.
- Over time, `others=1`: the other places of the level as grey lines behind the compared ones (`compare/compare-context.ts`): levels of at most 60
  places, never sensitive, categorical or modelled figures; the whole dataset is read only then. A place's trend links there.
- Over time names the chosen places that have no value.
- Over time's ready-made charts (`compare/time-charts.component.ts`): the country's written view `over-time` (ADR-0104, ADR-0145), all its words
  content. A figure opens for the country, or for its `places` (up to six ids of any level) with `others` as grey lines. `group` puts it under the heading
  `group.<id>` with `note.<id>` (first group: `note`). Group `country` follows the rule its note states (known from 2007 or before to 2023 or later);
  `places` are chosen by a rule the card says, never picked for the story. Tests hold the years and the places; keep figures that did not improve.
  On the page, not in the panel: `compare-panel.component.ts` is at the 600-line limit.
- Copy link (`lx-copy-link`): copies `location.href`; falls back to a selected read-only field.
- Downloads carry credits (`core/data/download-credits.ts`): own licence or each source's, attributions, computed
  notes, disclaimer. CSV: table first, then `#,<text>` note rows; split into parts past Excel's row limit
  (ADR-0025). JSON/GeoJSON: top-level `attribution`, `licence`, `sources`, `contents`, `disclaimer`.
- About (`features/about`, `methodology.ts`): every list from the catalog (flags, directions, formulas, licences).
- Source chips (`lx-source-chip`; three or more sources fold into "Sources (16)", none beside a licence credit, ADR-0124) and `lx-open-in`
  links (ADR-0056) next to every indicator. Table names link to the place at
  the figure shown: `placeLink(id, ref)` → `/places/<id>#value-<dataset>/<indicator>` (ADR-0118; bind `[fragment]` too). The
  page finds the tab (`targetOfFragment`, `place-tabs.ts`).
