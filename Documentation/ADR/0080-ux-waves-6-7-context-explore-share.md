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
