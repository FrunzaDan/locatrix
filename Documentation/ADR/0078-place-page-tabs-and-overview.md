# ADR-0078: Place page split into tabs, with an Overview first

- Status: Proposed (2026-12-09)
- Amends: the place page of roadmap D1, ADR-0037 (place files), the UX wave's table of contents

## Context

A place's page (`/places/:id`) had grown to every published value of the place (a municipality has 900+ values in 18
categories) on one long page, with a sticky table of contents that scrolled to each section. The owner (2026-12-09):
keep the horizontal row of sections, but split them properly instead of scrolling, and open on an Overview with the
most important values of each category in charts and the map of the place; clickable, linked everywhere, with
transitions.

## Options

1. Keep one page and the scroll spy, add an Overview card at the top. The page stays as long; no real split.
2. Material tab group (`mat-tab-group`): tabs not in the address, panels rendered lazily, Material's slide.
3. Child routes per tab (`/places/:id/economy`): one route per category; the page's state reloaded per tab.
4. One route, the tab in a query parameter (`?tab=economy`), links as tabs, every panel in the page and the inactive
   ones `hidden`.

## Decision

Option 4.

- Tabs: Overview (default, no parameter), Stands out (not on the country's page), one per top-level category
  (ADR-0047), Around (MPs, places that started alike, neighbours, points nearby, places inside), Data and sources
  (two-source checks, gaps, sources, downloads). `features/place/place-tabs.ts`; the bar is
  `tab-bar/place-tab-bar.component`: links with `aria-current="page"`, a sliding marker, ← → Home End between links, a
  select below 720 px.
- The tab is part of the address: a tab can be bookmarked, shared, opened in a new browser tab and reached with
  Back. An unknown tab shows the Overview; a sub-category's opens its parent's; `?twins=` opens Around; a link from
  before the tabs (`#place-category-economy`) is rewritten to its tab with the fragment kept.
- Every panel stays in the page and inactive ones are `hidden`: switching is instant, the image download of a
  category still works, and a printed page prints every panel. A shown panel fades in from the side travelled.
- `checks.json` loads when the Data tab opens or printing starts (no longer when a marker scrolls into view).
- The Overview picks published values by stated rules (`overview/place-overview.ts`; said on the page) and computes
  none: a population first, then values with a better side, rates and shares, long and recent series; one per
  dataset, three per category; sensitive, categorical, modelled and ancestors' values are never picked.
- The Overview's map (`lx-place-overview-map`) colours the place's level around it with one key value, on Explore's
  scale; a click opens another place's page. It uses MapLibre's cooperative gestures (new `cooperativeGestures`
  input of `lx-choropleth-map`), so the wheel scrolls the page. It loads only once the Overview is shown.
- The Overview also counts what is published (values, categories, datasets, values in the top or bottom tenth),
  draws every ranked value as a dot per category (a fingerprint), the map's value for the place and its neighbours as
  bars, and the longest key series as small tiles. Counting and drawing published values is not a new figure.

## Consequences

- The first view of a place is short and visual; the full tables are one click away, each in its own tab.
- Rendering cost is unchanged (every value was already rendered); the map and the line chart load when the browser
  is idle.
- Headings moved up one level in category panels (h2 category, h3 sub-category); e2e specs that scrolled the
  page now open the tab first.
- The scroll-spy table of contents (`place-section-nav`, `section-spy.ts`) and the reveal-on-scroll directive are
  removed.
