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
- Place page specs open a tab first (`openPlaceTab`); `showEveryPlaceTab` only for the one whole-page axe run.

## Gotchas

- Slowest files: place-page, scenes, layout-overflow (fixed 1.5 s per page), place-sections, timetable, gods-eye.
- `analytics-gallery` "moves the dots" (timing project) checks that a step keeps the same ECharts chart (its
  `_echarts_instance_` id), not pictures of the move: under SwiftShader a frame of thousands of dots takes 300–900 ms.
  The move's settings are unit-tested.
