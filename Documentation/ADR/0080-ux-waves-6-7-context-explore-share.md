# ADR-0080: UX waves 6–7 — a place among all places, what changed, swipe maps, breaks, finding places, sharing

- Status: Proposed (owner, 2026-12-10: "do the first two waves only" of the ten ideas proposed that day)
- Date: 2026-12-10
- Builds on: ADR-0078 (place page tabs and Overview), ADR-0079 (UX waves 3–5), ADR-0009 (flags, `seriesBreak`)

## Context

The Overview shows where a place ranks and how it compares with its neighbours, but not where it sits among every
place of its level, nor what moved for it lately. Explore shows one year of one indicator at a time. Source breaks
are drawn on the full line charts only. There is no way to ask "which places meet these conditions", and nothing
made to be shared outside the site except the framed map.

## Decision

Two waves, split by owned folders:

- **UX wave 6**
  1. *Among all places* (`features/place/overview/distribution/`): every place of the level as a dot on the value the
     Overview map shows (its `valuesShown`, nothing fetched again), the place marked by shape and colour, its
     parent's places in a second colour, the reference line of Explore's scale; a dot names its place and opens it.
  2. *What changed* (`features/place/overview/changes/`): a timeline of the place's largest moves between two
     consecutive published periods, across its key values (the Overview's `overviewScore` rules: no sensitive,
     categorical, modelled or ancestor values). Each entry shows both published values with their periods; the change
     is computed as Explore's change view computes it and says so. A pair across a series break or a flagged value is
     not shown as a move. Colour only where a direction is cited; otherwise higher/lower in words, never red.
  4. *Swipe map* in Explore: a divider over the map compares two periods of the indicator, or two indicators of one
     period (each with its own scale and legend); two synced maps clipped at the divider, the divider a keyboard
     slider; the comparison is in the address.
- **UX wave 7**
  3. *Breaks, gaps and flags on every series*: wherever a series is drawn (sparklines, trend tiles, dataset Overview,
     compare and gaps charts), a `seriesBreak` flag draws a break, a missing period a gap (never a joined line), and a
     flagged value a hollow mark with the flag's label in words.
  6. *Find places* (`/find`, `findLink`): conditions on published values (above/below a number, the country's value
     or the parent's, top/bottom tenth) on one level, joined with "and", latest period of each; a list and a map of the
     places that meet them, with every value's source; the conditions in the address.
  8. *Share*: a card image built in the browser (place name, level and parent, key values with periods, sources and
     licences, the address) to download or hand to the system share sheet, and embed code for a place's trend chart
     (`/embed/chart`, like `/embed/map`).

Rules carried over: every value a published value with its source; no new figure except the stated change;
colours from `palette.ts` with red only for worse; sensitive and categorical values not ranked; no hard-coded country,
level or dataset id; every new text translated; keyboard use and axe pass; no new package.

## Alternatives

- A beeswarm drawn with ECharts: 200 kB loaded on the Overview for one row of dots; SVG is enough.
- A swipe plugin (maplibre-gl-compare): a new package for what two maps and a clip path do.
- Share images rendered at build time: thousands of files in the data bundle; the browser can draw one on request.

## Consequences

- New route `/find` and `/embed/chart`; new Overview sections; Explore gains a second map only while swiping.
- Waves gated with `./build-test.sh --skip-e2e` (owner's standing choice); agents update e2e specs, the owner runs them.

## Amendment 2026-12-10: ideas 7 and 9 (top and bottom, saved views)

Owner: "build the cheap quick wins ones" of the ideas left (5, 7, 9, 10); 7 and 9 reuse what is there, 5 (linked
scatter and map) needs the analytics guardrails and 10 (offline) a service worker, so both wait.

- *Top and bottom* in Explore (`features/explore/top-bottom/`): the five highest (or best) and five lowest (or worst)
  ranked places of the map level as grey bars on one scale (from zero, or from the lowest value when one is negative,
  said in words), each a place link; the ranking table's own rows and ranks (no gaps, nothing for an unranked
  indicator). Explore's period player steps it: bars slide to their new rank and length (FLIP with the Web Animations
  API; none under reduced motion), and a grey arrow says how many ranks each moved since the period shown before
  (forgotten when the indicator, level or value view changes). Nothing new is loaded.
- *Saved views* (`core/stores/saved-views.service.ts`, `shared/ui/save-view/`, `features/dashboard/saved-views/`):
  "Save view" on Explore, Analytics and Find places keeps the address under a name in `localStorage` (≤ 20, like My
  places); the dashboard lists them (move, rename, remove) and copies one link holding all
  (`/dashboard?views=<base64url of [[name, url], …]>`), which offers them to another browser and adds only on a
  click. Only `/explore`, `/analytics` and `/find` addresses are kept or accepted, so a link cannot send anyone
  elsewhere.
- Lazy pages must not use an Angular feature the first download lacks (`afterRenderEffect`, `ngModel`): `main` holds
  one copy of `@angular/core` and `@angular/forms`, and it grew 12 kB until both were replaced
  (`effect` + `afterNextRender`, a plain `input` event).

## Amendment 2026-12-10: idea 5 (pick out places on the correlation chart)

Owner: "implement idea 5". Under the 2D correlation chart, "Pick out places" (`correlation/linked/`,
`CorrelationLink` in the panel's providers): a box drawn on the chart (our own overlay mapped to dots with
`convertToPixel`, not ECharts' brush, which a redraw resets), or quick selections (above or below the chart's own
trend, as the residual map measures; the highest fifth on X or Y, ⌈n/5⌉ with ties). Picked dots keep their colour
with a ring, the others fade; the picked places are named A–Z as links (first 24), with the medians of both axes for
them and for all places; "Show them on a map" (loads when opened) draws them blue on grey, never a better/worse
colour, and a click on a place adds or removes it. Kept while indicators change, forgotten with the level; not in
the 3D tab. Off for sensitive X or Y (ADR-0048: places are not singled out across the board, as the residual map
already rules), with a sentence saying so. Nothing is concluded: medians beside medians, no sentence about them.

## Amendment 2026-12-10: richer hovers (hover cards, legend counts, two-way hover)

Owner: "do 1, 2 and 3" of the hover ideas. (1) One hover card for map places and chart dots
(`shared/hover-card/`, `.lx-hover-card` in `styles.scss`), built as DOM from text only: name, parent (not the
country; `PARENT_NAME`, which reaches the geography store only when a card asks), the host's own value lines, a bar
from the lowest to the highest value shown with the reference ticked, the rank in words, and a hint. Explore's map adds
a small trend of up to 10 periods from the place's file, appended when it loads. Sensitive, categorical, bivariate and
coverage-gap values get no bar and no rank; sensitive charts get no bars. (2) Pointing at a legend entry says how many
places it holds ("8 places here"; none for "No data", as tiled boundaries do not say how many places there are);
the correlation maps' legends (`lx-swatch-legend`) now bring out their places as `lx-map-legend` already did, and the
correlation chart's colour key gets one swatch per side of the reference that brings out its dots (ECharts'
highlight, no redraw; off for sensitive data and on the 3D chart). (3) On Explore, the map, the ranking table and Top
and bottom share the place pointed at: a row or a bar outlines its place on the map, and a place under the pointer
marks its row and bar. The table does not scroll to the row (it is paged and would jump under the reader).

