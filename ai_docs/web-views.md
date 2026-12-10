# Web: value views, time, take-away, dashboard (waves 11–13)

## What it is

Roadmap D4, D5, D7, D10 (wave 11 (`Documentation/Roadmap/history.md`)): computed value views on the maps (change, per inhabitant,
per km²), play through time, PNG downloads, the printed place page, `/embed/map` and the reworked dashboard.

## Value views

Change, difference, per inhabitant, per km²: [web-value-views](web-value-views.md). Modelled indicators:
[indicator-kind](indicator-kind.md).

## Play through time (`shared/ui/period-player`, `shared/analytics/period-range.ts`)

- Next to the period select: step, play/pause, loop, speed (2/1/0.5 s); Space and ←/→ on the player; polite live
  region. Reduced motion: steps only. Plays oldest → newest from the period shown, only periods where the view holds.
- The page's `periodPlay()` loads the years one by one (progress), capped by `PLAY_CAP` (12 year files / 750,000 values
  from the manifest counts). `scaleRange` (`PlayScale`): every measured value of the range and the country's value in
  the last period as reference; legend "colours fixed over …" (a total adds "average of every year played"); clears on any change made outside the player. URL keeps
  only `period`. God's Eye bivariate: steps only.

## Take-away (D7)

- `lx-image-export`: `[target]` offers `exportImage()` (map: read the canvas in a `render` event, no
  `preserveDrawingBuffer`; line/scatter/3D charts) or is a card element (place page, `shared/export/card-image.ts`); footer from
  `shared/export/image-credits.ts` (`layoutFooter`; `data-footer` test hook); a refused canvas read gives a CORS notice. Images
  ≤ 4,096 px high (`fitScale`: the scale drops, the footer says so); card columns never below their widest word; drawn
  on the theme's surface (`chartInk(theme)`). `/embed/map?theme=light|dark` (default: the system's; never stored).
- Place page print (`@media print` in `place-page` and `shell` SCSS): headline values, values by category, gaps,
  sources; a `.print-only` colophon (date, page URL).
- `/embed/map` (`features/embed`, rendered outside the shell by `App`/`isEmbedUrl`): Explore's parameters incl.
  the value view, map, legend, credits, compact disclaimer, absolute "View on" link; no cookies or tracking. Snippet
  (`shared/url/embed.ts`) on About, "Embed a map". Host: only `/<lang>/embed/*` may be framed (roadmap workstream E).
- `/embed/chart` (UX wave 7, `features/embed/embed-chart*`): one place's series of one indicator (`place`, `dataset`,
  `indicator`, `theme`), credits, disclaimer, absolute link; its code and the share card come from `lx-share-place`
  in the place header (`shared/share/`, README: a 1200×630 canvas card, ≤ 4 values with period and source, PNG or
  the system share sheet).
- Find places (`/find`, UX wave 7, `features/find/README.md`): one level, ≤ 5 conditions joined with "and" on each
  indicator's latest period (a number, the country's or the parent's value, highest/lowest tenth); no sensitive,
  categorical or modelled indicator; `?level=&c=<ds>.<ind>:<op>[:<n>],…`; count, SVG map (tiled levels after "Show
  map"), sortable table, CSV with credits; loads one year file per indicator.

Swipe map (UX wave 6, ADR-0080, `features/explore/swipe/`): Compare puts a second map over Explore's, clipped at a
divider (`role=slider`), cameras linked (`cameraPartner`), destroyed when stopped. Two periods on one scale, or two
indicators each on its own (same level and period, never an `isForbiddenPair`); only the left year is loaded;
`swipe=<period>|<dataset>.<indicator>` and `split` in the URL; image export off while comparing.

Top and bottom (2026-12-10, ADR-0080 amendment, `features/explore/top-bottom/`): under Explore's map, the 5 best/highest and
5 worst/lowest ranked places of the level as grey bars (the ranking table's rows), place links; the period player
slides them (FLIP, not under reduced motion) and grey arrows give ranks moved since the period shown before.

Explore remembers the query it last wrote (`written`, `fromOutside`), so the router's late echo doesn't undo a quicker
change (N then P); its URL also holds `category` and `tab=uat` (defaults left out, bad values give a notice).

## Dashboard (D10, `features/dashboard`, `dashboard-categories.ts`, `dashboard-newest.ts`; movers in `shared/analytics/dashboard-movers.ts`)

- My places (UX wave 4, `dashboard/my-places/`): pinned places first (name and parent as place links with previews,
  level, a "New data since your last visit" dot from `changelog.json` days after the place's last-seen build day for
  datasets with values at its level, move up/down, unpin); no pins: a hint with a search button (Ctrl+K). Category
  tile headings open `/categories/<id>`, their counts the filtered dataset list (UX wave 3).
- Saved views (2026-12-10, `dashboard/saved-views/`, `core/stores/saved-views.service.ts`, `shared/ui/save-view/`): "Save view"
  on Explore, Analytics, Find keeps the address under a name (`localStorage`, ≤ 20, only those three paths); the
  dashboard lists, moves, renames, removes, and copies `/dashboard?views=<base64url>`, which offers its views.
- Category tiles (datasets, indicators, latest period; "Datasets and places" per level; link to `datasets?category=<id>`), biggest
  movers (featured indicators at the coarse map level, `moverPeriods`: latest vs the one before, a month or quarter vs
  a year earlier; `percentChanges`, "(computed)", better/worse only with a direction),
  newest datasets (version date), "Recently changed", rankings, freshness. Area `dashboard`.
- Wave 13: a "Data checks" tile before freshness ([two-source-checks](two-source-checks.md)); KPIs and movers skip
  modelled indicators ([indicator-kind](indicator-kind.md)).
- UX wave 2: dashboard KPI cards show `categoryIcon` and a grey `changeIcon` arrow; "Recently changed" is a timeline
  (icons per change kind, relative date). Datasets (F): category icons, a "Recently changed" dot (version date ≤ 30 days,
  `features/datasets/dataset-freshness.ts`), level and period strips (`features/datasets/dataset-strips.ts`); About: licence-kind icons and key
  (`features/about/licence-kind.ts`: open, share-alike by ODbL/-SA/share-alike, non-commercial, not stated); Data operations groups
  issues by severity in `.lx-expand` folds; `lx-page-header [icon]` with `navIcon(path)`.
- Dataset page (UX wave 3, ADR-0079): tabs in the address (`?tab=`; Overview · Indicators · Sources and licences ·
  Details and provenance; `#indicator-<id>` opens Indicators and scrolls to the row). The Overview maps a key
  indicator's latest period, counts the spread, lists the highest and lowest places, shows coverage by level × period
  and a card per indicator with the country's sparkline: `features/datasets/dataset-overview/README.md`.
