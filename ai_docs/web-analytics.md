# Web: Analytics, Explore URL, links, downloads, About

## What it is

URL state of Explore and Analytics, the Analytics tabs, copy link, bad-link notices, downloads with credits, About.

## How it works

- Explore URL (`shared/url/explore-url-state.ts`): `dataset`, `indicator`, `level`, `period`, `place`, `category`,
  `tab`; rewritten in place once `ready()`.
- Explore's and the embedded map's level (`shared/map/map-levels.ts`, `chooseMapLevel`): the link's or the switch's
  stays, even where the indicator is empty (said under the filters, with a button to a level that has values);
  otherwise the default among the levels where the **indicator** has values (its dataset may have more), read from
  the outline. Until that has loaded no boundaries are fetched. The picker lists municipality-only datasets too.
- Analytics URL (`features/analytics/analytics-url-state.ts`): `tab=compare|correlation|correlation3d|groups|links|gaps|clusters|standouts|relations`.
  Each panel parses its own keys and reports `{state, notices, query}`; the page owns the URL (`replaceUrl`).
  Correlation `x/xperiod/y/yperiod/level` (+ `z` on 3D), `xfrom`, `logx`, `lag`, `size`, matrix `cview=matrix…`
  ([web-correlation](web-correlation.md)); Groups `g*` ([web-groups](web-groups.md)); Gaps `gap*`
  ([web-gaps](web-gaps.md)); Links found `l*`; Clusters `cl*`
  ([web-clusters](web-clusters.md)); Stand-outs `so*` ([web-standouts](web-standouts.md)); Relations `r*` ([web-relations](web-relations.md)).
- Links found (`features/analytics/links/`): reads `links.json` ([analytics-links](analytics-links.md)); verdicts
  per control (holds/weakens/vanishes/flips); computed chips only, never a finding sentence; a row opens 2D or 3D. Change chips (ADR-0088): "Changes
  <from>→<to>: ρ, n" and a verdict (moves together: same sign, |ρ| ≥ 0.2; not in changes: |ρ| < 0.2; opposite);
  filter `lchange=1`; "Open the changes" opens 2D with `xfrom`/`yfrom`; CSV `change_*` columns.
- Place names on every page (lists, chart labels, sentences, what a map says) come from `PlaceNames.name(id)`
  (`shared/geography/place-names.ts`): a name used twice in its level gets its parent ("Albești, Botoșani"), others stay
  bare. Bare on purpose: a name with its parent beside it (heads, cards, a table's detail line), a list inside one parent,
  and CSV rows, which have the id. Tests: `withSameNames()` (`testing/same-names.ts`).
- Bad-link notice (`lx-link-notice`): each page says which parameter it could not use and what it shows instead.
- Copy link (`lx-copy-link`): copies `location.href`; falls back to a selected read-only field.
- Downloads carry credits (`core/data/download-credits.ts`): own licence or each source's, attributions, computed
  notes, disclaimer. CSV: table first, then `#,<text>` note rows; split into parts past Excel's row limit
  (ADR-0025). JSON/GeoJSON: top-level `attribution`, `licence`, `sources`, `contents`, `disclaimer`.
- About (`features/about`, `methodology.ts`): every list from the catalog (flags, directions, formulas, licences).
- Source chips (`lx-source-chip`) and `lx-open-in` links (ADR-0056) next to every indicator; table names link to
  `/places/<id>`.
