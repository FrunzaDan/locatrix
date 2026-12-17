# End-to-end specs

## What it is

What the less obvious specs in `src/UI/e2e/` cover (names not listed here say what they test). How the suite runs:
[e2e-tests](e2e-tests.md).

## Specs

- `smoke.spec.ts`: every route of `app.routes.ts` opens; shell keys, search, `/ro/`, axe on three pages.
- `pages.spec.ts`: every page renders from the data and its main interaction works.
- `a11y-axe.spec.ts`, `dark-mode.spec.ts`: axe in light and dark (by part on big pages),
  theme persistence, print in light, `theme=` on the embed. `a11y-keyboard`, `map-keys-help`: keyboard use.
- `i18n.spec.ts`: `/ro/`, the language switch, the root page and old links.
- `performance.spec.ts`: budget per page (bytes, requests, ready time). Timing project:
  `gods-eye-response`, `indicator-picker` (typing latency), `analytics-gallery`.
- God's Eye: `gods-eye` (levels, search, dossier, URL), `overlay-pick` (tiled point and line clicks, bad `otime`),
  `overlay-time`, `lines`, `scenes`, `change-map` (dossier by part), `live` (stubbed USGS/EMSC), `timetable` (a known
  train at 2027-01-04 23:45, Sighișoara departures), `city-transit`, `nearby`, `gods-eye-feature-count`.
- Explore and Analytics: `explore-swipe`, `explore-top-bottom`, `hover-cards`, `correlation-templates` (opens each
  example), `correlation-residuals` (map, CSV, sensitive rule, paradox chip), `correlation-linked`,
  `analytics-links` (rows from `links.json`, opens 2D/3D with `wealth`), `analytics-groups`, `analytics-gaps*`,
  `analytics-matrix`, `analytics-url`, `compare-ranks`.
- Place page (open a tab first: `openPlaceTab`; `showEveryPlaceTab` for the one whole-page axe run): `place-page`,
  `place-sections` (county value on a municipality page, Two sources, parts of a whole), `place-twins`,
  `place-versus`, `place-inside-maps`, `place-distribution`, `place-changes`, `place-print`, `representation`.
- Data and links: `former-ids` (old dataset/overlay ids open and rewrite the address), `download-credits`,
  `downloads-excel`, `sources-links`, `checks`, `cited-reference`, `traits`, `modelled`, `uat-tiles`, `osm` (ODbL
  attribution), `categories` (aliases, parents), `place-fix` ("Show departures").
- Other pages: `dataset-overview` (tabs, old `#indicator-` anchor, phone arrows and swipe), `category-page`,
  `global-search`, `shell-nav`, `my-places`, `saved-views`, `find`, `share`, `embed-map`, `image-export`.

## Gotchas

- Full desktop suite 2026-12-15: 666 s, nothing else running (871 s before the axe change, [e2e-tests](e2e-tests.md));
  slowest files: place-page, scenes, layout-overflow (fixed 1.5 s per page), place-sections, timetable, gods-eye.
- `analytics-gallery` "moves the dots" (timing project) checks that a step keeps the same ECharts chart (its
  `_echarts_instance_` id), not pictures of the move: under SwiftShader a frame of thousands of dots takes 300–900 ms,
  so the old screenshot "during" the 700 ms move failed 6 of 7 runs. The move's settings are unit-tested; 10/10 green.
