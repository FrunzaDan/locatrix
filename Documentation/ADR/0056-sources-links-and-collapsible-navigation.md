# ADR-0056: A source and a way onward on every value; a collapsible sidebar

**Status:** Proposed (2026-12-05, UX wave; owner: "add sources on every data", "improve hyperlinking", "the left menu
bar to be made small"). Builds on ADR-0010, ADR-0024 (WCAG 2.2 AA) and `ai_docs/web-colour-a11y.md`.

## Context
- KPI cards, bar lists, tables and most charts showed a value without its source. Links between pages were built by
  hand in each component, and place names were often plain text. The sidebar was always 240 px on wide screens.

## Decision
- **Source chip** `lx-source-chip` (`sources`, optional `datasetId`, `indicatorId`): "Source: <name>, … · Dataset". A
  source's name links to `/about#source-<id>`; attribution and licence show on hover and focus; "Dataset" opens
  `#indicator-<id>`. Every view of published values places one; licence lines stay. Shared display components inject
  no services, so the page that knows the dataset places the chip.
- **Links** (`shared/url/app-links.ts`): `placeLink`, `datasetLink`, `exploreLink`, `godsEyeLink`, `compareLink`,
  `sourceLink`, carrying level, period and place. A place name next to its value links to its page. Fragment links
  scroll once the target renders.
- **Sidebar:** wide screens may collapse it to an icon rail (names as tooltips and accessible names), remembered in
  `localStorage` (`lx-nav`); below 960 px it slides over the page. Reduced motion: no slide.
- Motion never animates a number through values that are not the data; a control answers at once, heavy work after
  the next frame.

## Consequences
- About lists every source with an anchor; dataset pages anchor each indicator. Link text names its target.
