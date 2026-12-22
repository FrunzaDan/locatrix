# Web: time, take-away, Explore extras, dashboard, dataset page

## What it is

Play through time, image downloads, print, embeds, Find places, Explore's swipe and top/bottom, the dashboard and the
dataset page. Computed values: [web-value-views](web-value-views.md).

## How it works

- Period player (`shared/ui/period-player`): step, play, loop, speed; reduced motion: steps only. `periodPlay()`
  loads years one by one, capped by `PLAY_CAP`; colours fixed over the range played. The URL keeps only `period`.
- Images (`lx-image-export`): map canvas read in a `render` event, charts, or a card element; footer with credits
  (`shared/export/image-credits.ts`); ≤ 4,096 px high. Place page print: `@media print` + a `.print-only` colophon.
- `/embed/map` and `/embed/chart` (`features/embed`, outside the shell): Explore's parameters or one place's series;
  credits, disclaimer, absolute link; `theme=`; no cookies. A place chosen in the frame goes into its link only. Only `/<lang>/embed/*` may be framed. Share card:
  `shared/share/` (1200×630 PNG).
- Find places (`/find`, `features/find/README.md`): one level, ≤ 5 conditions on latest periods; no sensitive,
  categorical or modelled indicator; count, map, table, CSV with credits.
- Explore swipe (ADR-0080, `features/explore/swipe/`): a second map clipped at a divider, cameras linked; two periods
  on one scale or two indicators (never an `isForbiddenPair`); `swipe=`, `split`. A play holds the left period and the
  colours still; the one legend of two periods counts and draws each side (`sides`). Both maps' hover cards open in
  the page's map, above the divider (`mapPopup`, `--lx-map-card-layer`), so neither side cuts them.
- Explore top and bottom (`features/explore/top-bottom/`): 5 highest and lowest ranked places as grey bars; the
  player slides them.
- Explore remembers the query it last wrote, so a late router echo never undoes a newer change.

## Dashboard (`features/dashboard`)

- My places (pins in `localStorage`, ≤ 12, nothing sent; "new data" dot from `changelog.json`), saved views
  (`localStorage`, ≤ 20, Explore/Analytics/Find; `/dashboard?views=<base64url>` shares them).
- Category tiles, biggest movers (featured indicators, latest vs previous; better/worse only with a direction),
  newest datasets, recently changed, rankings, freshness, "Data checks" tile. KPIs and movers skip modelled indicators.
- Tiles load only the years they show (`dashboard-periods.ts`): each one's latest period and the one `lag` periods
  back, counted in the periods of every level from the outline, never in the loaded index (it lacks years between).

## Dataset page (ADR-0079)

Tabs in `?tab=` (Overview, Indicators, Sources and licences, Details); `#indicator-<id>` opens Indicators. The
Overview: `features/datasets/dataset-overview/README.md`.
