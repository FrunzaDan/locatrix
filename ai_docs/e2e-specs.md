# End-to-end specs

## What it is

What the less obvious specs in `src/UI/e2e/` cover (names not listed here say what they test). How the suite runs:
[e2e-tests](e2e-tests.md).

## Specs

- `smoke.spec.ts`: every route of `app.routes.ts` opens; shell keys, search, `/ro/`, axe on three pages.
- `pages.spec.ts`: every page renders from the data and its main interaction works.
- `performance.spec.ts`: budget per page (bytes, requests, ready time). Timing project:
  `gods-eye-response`, `indicator-picker` (typing latency), `analytics-gallery`.
- `icon-gallery`: Data operations' icon gallery opens by its button and by `/admin#icons`; axe on it.
- `timetable`: a known train at 2027-01-04 23:45, Sighișoara departures.
- `scroll-position`: a filter, row or tab leaves the reader in place; another page starts at its top, Back returns to the reader's place ([web-scroll](web-scroll.md)).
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
- `change-breaks`: no change across a break (Explore, CSV, embed, God's Eye, correlation, 360 px in Romanian).
- `honest-maps`: nearest on an incomplete map, a town before its county, rank moves and two periods across a break, people-bars sentences,
  44 px buttons on Find.
- `overlay-time` "opens the years again…": stretches the closing of a select, so a lost click or an invisible list fails every time.
