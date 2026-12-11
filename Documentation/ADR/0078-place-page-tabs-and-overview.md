# ADR-0078: Place page split into tabs, with an Overview first

**Status:** Proposed (2026-12-09). Amends the place page of roadmap D1, ADR-0037 and the UX wave's table of contents.

## Context
A place's page (`/places/:id`) showed every published value (900+ for a municipality, 18 categories) on one long
page with a scroll-spy table of contents. Owner (2026-12-09): split the sections properly and open on an Overview of
the most important values in charts and a map. Rejected: an Overview card on the long page; `mat-tab-group` (tabs
not in the address); child routes per tab (state reloaded per tab).

## Decision
- One route, the tab in `?tab=`, links as tabs (`features/place/place-tabs.ts`, `tab-bar/place-tab-bar.component`:
  `aria-current="page"`, sliding marker, arrow/Home/End keys, a select below 720 px).
- Tabs: Overview (default), Stands out (not on the country), one per top-level category (ADR-0047), Around (MPs,
  twins, neighbours, points nearby, places inside), Data and sources (two-source checks, gaps, sources, downloads).
- The tab is bookmarkable and reachable with Back. An unknown tab shows the Overview; a sub-category opens its parent;
  `?twins=` opens Around; old `#place-category-*` links are rewritten to their tab.
- `checks.json` loads when the Data tab opens or printing starts.
- The Overview picks published values by stated rules (`overview/place-overview.ts`, said on the page) and computes
  none: a population first, then values with a better side, rates and shares, long and recent series; one per
  dataset, three per category; never sensitive, categorical, modelled or ancestors' values. It also counts what is
  published, draws ranked values as a fingerprint, neighbours as bars and key series as tiles.
- The Overview map (`lx-place-overview-map`) colours the level around the place on Explore's scale, with MapLibre's
  cooperative gestures (new `cooperativeGestures` input of `lx-choropleth-map`).

## Consequences
- The scroll-spy table of contents and reveal-on-scroll directive are gone; category headings moved up one level.

## Amendment (2026-12-10): a panel is built when first opened
- Building every panel hidden meant ~75,000 elements and seconds of blocking. Stands out and category panels are now
  built when first shown and then kept (`builtTabs` in `place-tab-effects.ts`), and all at once when printing is
  coming (`beforeprint`, Ctrl/Cmd+P, the print media query). ~3,500 elements on open; map ready at ~2.6 s in the e2e
  browser. e2e `showEveryPlaceTab` and unit tests send `beforeprint` to build every panel.
