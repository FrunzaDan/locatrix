# End-to-end specs

Read when: you look for the browser test of a behaviour, or one of them fails.
Last verified: 2026-12-25, 1c49b69d

## What it is

What the less obvious specs in `src/UI/e2e/` cover (names not listed here say what they test). How the suite runs:
[e2e-tests](e2e-tests.md).

## Specs

- `smoke.spec.ts`: every route of `app.routes.ts` opens with its heading. The other `@smoke` tests: shell keys in `shell-nav`, search in
  `global-search`, `/ro/` in `i18n`, axe on three pages in `a11y-axe`, no sideways scroll in `layout-overflow`.
- `pages.spec.ts`: every page renders from the data and its main interaction works.
- `performance.spec.ts`: budget per page (bytes, requests, ready time). Timing project:
  `gods-eye-response`, `indicator-picker` (typing latency), `analytics-gallery`.
- `icon-gallery`: Data operations' icon gallery opens by its button and by `/admin#icons`; axe on it.
- `timetable`: a known train at 2027-01-04 23:45, Sighișoara departures.
- `scroll-position`: a filter, row or tab leaves the reader in place; another page starts at its top, Back returns to the reader's place, also between tabs ([web-scroll](../web/web-scroll.md)).
- `on-this-page`: the list of sections, its links, copied address and Back (ADR-0119); no two sections of a
  place's Overview share a name, in English or Romanian.
- `count-map-links`: a count → its things on the map → the count again; kinds, year, no link where the map shows more (ADR-0120).
- `place-populations`: each population once among the key values, whom it counts, why they differ; births and people aged 65+ at every level and side by side; the old `#place-headlines` (ADR-0127).
- `in-short-links`: every sentence of "In short" leads to a part of the page that is there; Back returns to it.
- `neighbours-card`: the figure picked in the card, in the address, on the map and in Compare; a figure the place lacks (ADR-0121).
- `place-figure-links`: a link to a place opens its figure's row; tiles, value details and `cplace` (ADR-0118).
- `compare-maps`: the Compare page's maps load when scrolled to, one per place, stacked at 360 px. `gods-eye-stories`: a story from the
  panel to its link, opened without the draft; a damaged link.
- `train-trip`: the trip planner and a station's day, followed trains, the link. `city-stop`: a city stop's departures.
  `layer-finder`: search, recent layers, sets. `rail-travel-time`: the indicator, places without a value, the doubtful-station flag.
- `map-height`: a map in a short box (phone place page, small embed) leaves what is under it visible and clickable.
- `gods-eye-layout`: the phone legend is a button; at 1024 and 1280 px the details stand under the table; value flags never
  break inside a word.
- Place page specs open a tab first (`openPlaceTab`); `showEveryPlaceTab` only for the one whole-page axe run.

## Gotchas

- Slowest files: place-page, scenes, layout-overflow (fixed 1.5 s per page), place-sections, timetable, gods-eye.
- `analytics-gallery` "moves the dots" (timing project) checks that a step keeps the same ECharts chart (its
  `_echarts_instance_` id), not pictures of the move: under SwiftShader a frame of thousands of dots takes 300–900 ms.
  The move's settings are unit-tested.
- Written views and their neighbours: `place-here`, `place-budget`, `place-generations`, `place-childhood`, `place-air`, `place-train`, `people-bars`,
  `small-groups`; the distance search is in `find.spec.ts`. `place-sheet`: the printed summary (pages, requests, button, Romanian,
  a place with several budgets); `place-print`: what the other tabs print;
  `place-claims`: link, ranks, copy, search, Romanian at 360 px. The 25 places around Sibiu in `find.spec.ts` come from `centres.json`.
- `flag-links`: a flag opens its explanation on the dataset page, Back, the details dialog closes, the keyboard (ADR-0122).
- `pointed-place`: a place pointed at in a map, chart or row is marked in the others: place Overview, God's Eye, small maps, correlation (ADR-0123).
- `scroll-position` "still glides": Back pressed during a smooth scroll; the time to Back is measured in the page, not by the test runner.
- `source-lines`: "Sources (16)" opens in place, print has the names, 360 px, no source named twice in a place's card (ADR-0124).
- `analytics-questions`: every question under a figure opens its Analytics tab on that figure, without a notice (ADR-0125).
- `place-stand-outs`: the Stands out tab by category: no row links twice to one page, the counts, "Show all", Back to a value it added (ADR-0126).
- `change-breaks`: no change across a break (Explore, CSV, embed, God's Eye, correlation, 360 px in Romanian).
- `honest-maps`: nearest on an incomplete map, a town before its county, rank moves and two periods across a break, people-bars sentences,
  44 px buttons on Find.
- `overlay-time` "opens the years again…": stretches the closing of a select, so a lost click or an invisible list fails every time.
