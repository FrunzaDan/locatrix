# ADR-0056: A source and a way onward on every value; a collapsible sidebar

**Status:** Proposed (2026-12-05, UX wave plan `agent-plan-2026-12-05c.md`; owner: "add sources on every data, index",
"improve hyperlinking", "the left menu bar to be made small"). Builds on ADR-0010 (Material), ADR-0024 (WCAG 2.2 AA)
and the motion rules in `ai_docs/web-colour-a11y.md`.

## Context
- Attribution lines (`lx-source-attribution`) are printed where a page shows a dataset (licence obligations), but KPI
  cards, bar lists, the entity panel, tables and most charts show a value without saying where it comes from.
- Links between pages are built by hand in each component (`['/places', id]`, `['/datasets', id]`, God's Eye's
  `layer=`); place names in tables and lists are often plain text, and an indicator rarely leads to its other views.
- The sidebar is always 240 px wide on wide screens; it only slides away below 960 px.

## Options
1. Each page adds sources and links its own way. Rejected: the forms drift and some views stay without.
2. **One short source line (`lx-source-chip`) and one set of link builders (`utils/app-links.ts`), placed by the
   pages.** Chosen. Shared display components keep taking inputs and injecting no services, so the page that knows
   the dataset places the chip next to them.

## Decision
- **Source chip** `lx-source-chip` (`sources`, optional `datasetId`, `indicatorId`): "Source: <name>, … · Dataset".
  A source's name links to its entry on the About page (`/about#source-<id>`: publisher, licence, link out), its
  attribution and licence show on hover and focus; "Dataset" opens the dataset page at the indicator
  (`#indicator-<id>`). Every KPI, chart, table, list and panel that shows published values places one; the licence
  lines stay where they are.
- **Links** (`utils/app-links.ts`): `placeLink`, `datasetLink`, `exploreLink`, `godsEyeLink`, `compareLink`,
  `sourceLink`. A place name next to its value links to its page; an indicator offers its other views (Explore,
  God's Eye, Compare, dataset page) with the level, period and place carried over. Fragment links scroll once the
  target has rendered (pages load data after navigation).
- **Sidebar**: wide screens may collapse it to an icon rail (names as tooltips and accessible names), remembered in
  `localStorage` (`lx-nav`, nothing else), toggled by a button and a key; it slides; below 960 px it keeps sliding in
  over the page. Reduced motion: no slide, the state still changes.
- Motion stays meaningless (never animates a number through values that are not the data) and off under reduced
  motion. A control answers at once (pressed state, then the work), heavy work after the next frame.

## Consequences
- The About page lists every source with an anchor; dataset pages give each indicator an anchor.
- More links mean more routes in e2e and axe runs; link text names its target (no "click here").
- The chip adds a line under many values; pages keep it on one line where space is short.
