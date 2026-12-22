# End-to-end specs

## What it is

What the less obvious specs in `src/UI/e2e/` cover (names not listed here say what they test). How the suite runs:
[e2e-tests](e2e-tests.md).

## Specs

- `smoke.spec.ts`: every route of `app.routes.ts` opens; shell keys, search, `/ro/`, axe on three pages.
- `pages.spec.ts`: every page renders from the data and its main interaction works.
- `performance.spec.ts`: budget per page (bytes, requests, ready time). Timing project:
  `gods-eye-response`, `indicator-picker` (typing latency), `analytics-gallery`.
- `timetable`: a known train at 2027-01-04 23:45, Sighișoara departures.
- `scroll-position`: a filter, row or tab leaves the reader in place; another page starts at its top, Back returns to the reader's place ([web-scroll](web-scroll.md)).
- `map-height`: a map in a short box (phone place page, small embed) leaves what is under it visible and clickable.
- `gods-eye-layout`: the phone legend is a button; at 1024 and 1280 px the details stand under the table; value flags never
  break inside a word.
- Place page specs open a tab first (`openPlaceTab`); `showEveryPlaceTab` only for the one whole-page axe run.

## Gotchas

- Slowest files: place-page, scenes, layout-overflow (fixed 1.5 s per page), place-sections, timetable, gods-eye.
- `analytics-gallery` "moves the dots" (timing project) checks that a step keeps the same ECharts chart (its
  `_echarts_instance_` id), not pictures of the move: under SwiftShader a frame of thousands of dots takes 300–900 ms.
  The move's settings are unit-tested.
