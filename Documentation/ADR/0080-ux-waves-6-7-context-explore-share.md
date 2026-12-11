# ADR-0080: UX waves 6–7 — a place among all places, what changed, swipe maps, breaks, finding places, sharing

**Status:** Proposed (owner, 2026-12-10: "do the first two waves only" of ten ideas). Builds on ADR-0078, ADR-0079
and ADR-0009 (flags, `seriesBreak`).

## Context
The Overview did not show where a place sits among every place of its level or what moved for it lately; Explore
showed one year of one indicator; breaks were drawn only on full line charts; nothing found places by conditions or
was made to share outside the site.

## Decision
- **UX wave 6**
  1. *Among all places* (`features/place/overview/distribution/`): every place of the level as an SVG dot on the
     Overview map's value (nothing fetched again), the place marked by shape and colour, its parent's places in a
     second colour, the reference line of Explore's scale. No ECharts beeswarm (200 kB for one row of dots).
  2. *What changed* (`features/place/overview/changes/`): the place's largest moves between consecutive published
     periods across its key values (Overview rules: no sensitive, categorical, modelled or ancestor values); both
     values and periods shown; the change computed as Explore's change view does, and said. No move across a series
     break or a flagged value. Colour only with a cited direction, never red otherwise.
  4. *Swipe map* in Explore: a keyboard-operable divider comparing two periods, or two indicators (each with its own
     scale); two synced maps clipped at the divider (no maplibre-gl-compare package); in the address.
- **UX wave 7**
  3. *Breaks, gaps and flags on every series*: a `seriesBreak` flag draws a break, a missing period a gap (never a
     joined line), a flagged value a hollow mark with its label in words.
  6. *Find places* (`/find`, `findLink`): conditions on published values (above/below a number, the country's or the
     parent's value, top/bottom tenth) on one level, joined with "and", latest period each; a list and map with
     sources; conditions in the address.
  8. *Share*: a card image built in the browser (name, level, parent, key values with periods, sources, licences,
     address) to download or share, and embed code for a trend chart (`/embed/chart`). Not rendered at build time.

Rules carried over: published values with sources; no new figure except the stated change; colours from
`palette.ts`, red only for worse; sensitive and categorical values unranked; no hard-coded ids; texts translated;
keyboard and axe pass; no new package.

## Consequences
- New routes `/find` and `/embed/chart`; Explore gains a second map only while swiping.
- Waves gated with `./build-test.sh --skip-e2e`; agents update e2e specs, the owner runs them.

## Amendment 2026-12-10: ideas 7 and 9 (top and bottom, saved views)
- 7. *Top and bottom* (`features/explore/top-bottom/`): the five highest and lowest ranked places of the map level as
  grey bars on one scale, from the ranking table's own rows; the period player slides bars to their new rank (FLIP,
  none under reduced motion) and an arrow says how many ranks each moved. Nothing new loaded.
- 9. *Saved views* (`core/stores/saved-views.service.ts`): "Save view" on Explore, Analytics and Find keeps the
  address under a name in `localStorage` (≤ 20); the dashboard lists them and shares one link
  (`/dashboard?views=<base64url>`), added only on a click; only `/explore`, `/analytics` and `/find` addresses are
  accepted. Idea 10 (offline) waits for a service worker.
- Lazy pages must not use an Angular feature `main` lacks (`afterRenderEffect`, `ngModel`): it grew `main` by 12 kB.

## Amendment 2026-12-10: idea 5 (pick out places on the correlation chart)
- Under the 2D correlation chart (`correlation/linked/`, `CorrelationLink`): a box drawn on the chart (own overlay via
  `convertToPixel`, not ECharts' brush) or quick selections (above/below the trend; the highest fifth on X or Y,
  ⌈n/5⌉ with ties). Picked places named A–Z as links (first 24) with medians for them and for all; "Show them on a
  map" draws them blue on grey, never a better/worse colour. Not in 3D; off for sensitive X or Y (ADR-0048), with a
  sentence saying so. No conclusion sentence.

## Amendment 2026-12-10: richer hovers
- (1) One hover card for map places and chart dots (`shared/hover-card/`), DOM from text only: name, parent, the
  host's value lines, a min–max bar with the reference, rank in words; Explore adds a small trend of up to 10 periods.
  No bar or rank for sensitive, categorical, bivariate or coverage-gap values. (2) A legend entry says how many places
  it holds ("8 places here"; none for "No data") and brings them out. (3) On Explore, the map, ranking table and Top
  and bottom share the place pointed at; the table does not scroll to the row.
