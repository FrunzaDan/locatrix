# Web: time, take-away, Explore extras, dashboard, dataset page

Read when: you change the player, image download, print, embeds, Find, the dashboard or a dataset page.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

## What it is

Play through time, image downloads, print, embeds, Find places, Explore's swipe and top/bottom, the dashboard and the
dataset page. Computed values: [web-value-views](web-value-views.md).

## How it works

- Period player (`shared/ui/period-player`; Explore: over the map, `compact`): step, play, loop, speed; reduced motion: steps only. `periodPlay()`
  loads years one by one, capped by `PLAY_CAP`; colours fixed over the range played. The URL keeps only `period`.
- Images (`lx-image-export`): map canvas read in a `render` event, charts, or a card element; footer with credits
  (`shared/export/image-credits.ts`) and, on God's Eye, each layer's marks (`gods-eye-image-legend.ts`); ≤ 4,096 px high. Place page print: the Overview
  prints a summary (`features/place/sheet`, view `one-page`, README there), at most two A4 pages; any other tab prints itself.
- `/embed/map` and `/embed/chart` (`features/embed`, outside the shell): Explore's parameters or one place's series;
  credits, disclaimer, absolute link; `theme=`; no cookies. A place chosen in the frame goes into its link only. Only `/<lang>/embed/*` may be framed. Share card:
  `shared/share/` (1200×630 PNG).
- Find places (`/find`, `features/find/README.md`): one level, ≤ 5 conditions on latest periods; no sensitive,
  categorical or modelled indicator; count, map, table, CSV with credits.
  `near=<place>:<km>` (5–100 km, beside the five conditions) keeps places by straight line from where people live in each
  locality (`levelCentres`, `shared/map/place-centres.ts`, ADR-0105); a county's centre is the middle of its area. Places with a
  missing value are counted and listed. Ready-made questions: view `find-questions`.
- Written views (ADR-0104, `features/place/views/`, one README each), figures and words from `Countries/<CC>/Content/views/<id>.json`:
  `budget` (three years added up, everything else = total − parts shown; the comparison loads one year on request), `generations`
  (`born=1996-2000`; five-year groups; years before a commune was split are left out), `childhood` (`childhood=<year>`; frost days only to
  2022), `air` (localities only; the nearest measuring station per pollutant, ADR-0108), `train-to-work` (localities only, `FINEST_LEVEL_VIEWS`; reads the timetable on screen only).
- Your years here (ADR-0138, `features/place/views/years/README.md`): `years=<birth year>` on the Overview; facts by the rules and in the words of
  `generations`, `childhood` and `one-page`, each linked to its view with the year set.
- Explore swipe (ADR-0080, `features/explore/swipe/`): a second map clipped at a divider, cameras linked; two periods
  on one scale or two indicators (never an `isForbiddenPair`); `swipe=`, `split`. A play holds the left period and the
  colours still; the one legend of two periods counts and draws each side (`sides`). Both maps' hover cards open in
  the page's map, above the divider (`mapPopup`, `--lx-map-card-layer`), so neither side cuts them.
- While the next period loads, Explore's panel, bars and tables keep the last one with its own year (`explore-shown.service.ts`). While two
  periods share a scale, the table and panel compare with that scale's reference.
- Explore top and bottom (`features/explore/top-bottom/`): 5 highest and lowest ranked places as grey bars; the
  player slides them.
- Across a series break (`explore-breaks.ts` `breaksWithin`, ADR-0106) top and bottom shows no moves and the swipe bar says the two
  periods cannot be compared; the years between are loaded for it, only for datasets with breaks.
- One pointed place per page (ADR-0123, `shared/pointed-place/`): the page or panel provides `PointedPlace`; maps, small maps, the strip
  and scatter charts join by themselves, a row or bar with `[lxPointsAt]="id"`. It marks only: nothing scrolls or pans to follow.
- Explore remembers the query it last wrote, so a late router echo never undoes a newer change.

## Dashboard (`features/dashboard`)

- First screen (`start/`): the search for the reader's own place, and the first featured ranking beside a small map of the same figure
  (`shared/map/key-map/`, also the category pages'); a place pointed at in one is lit in the other. Which figure: the content's `rankings`.
- My places (pins in `localStorage`, ≤ 12, nothing sent; "new data" dot from `changelog.json`), saved views
  (`localStorage`, ≤ 20, Explore/Analytics/Find; `/dashboard?views=<base64url>` shares them).
- Category tiles, biggest movers (featured indicators, latest vs previous; better/worse only with a direction),
  newest datasets, recently changed, rankings, freshness, "Data checks" tile. KPIs and movers skip modelled indicators.
  What rose and what fell share one bar scale (`lx-bar-list [beside]`). A KPI's unit is set smaller (`numberAndUnit`).
- Tiles load only the years they show (`dashboard-periods.ts`): each one's latest period and the one `lag`
  back: months and quarters on the calendar (the source skips some; then nothing is compared), years by their place in
  the outline's list, never the loaded index (it lacks years between).

## Dataset page (ADR-0079)

Tabs in `?tab=` (Overview, Indicators, Sources and licences, Details); `#indicator-<id>` opens Indicators. The
Overview: `features/datasets/dataset-overview/README.md`.
- Check a claim (`/claims?place=&claim=`, `features/place/claims/README.md`, view `claims`): what people say about a place beside the
  published figures. A "worst" claim gives this place's rank, count and range and never names the lowest place; other places' values load
  only when a rank is opened. Reached from "Told in plain words" and the search.
