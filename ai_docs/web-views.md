# Web: value views, time, take-away, dashboard (waves 11–12)

## What it is

Roadmap D4, D5, D7, D10 (plan `agent-plan-2026-12-04f.md`): computed value views on the maps (change, per inhabitant,
per km²), play through time, PNG downloads, the printed place page, `/embed/map` and the reworked dashboard.

## Value views (`utils/value-view*.ts`, ADR-0030 + amendment)

- Explore and God's Eye read the main indicator only through `viewValues(view, inputs)` → `ViewedValues` (values, one
  `flag(id)`, `countryValue`, `label`, unit, decimals, `aggregation`, `csvColumns`, `notes`, optional `describe(id)`).
  Published = what the index holds; a branch that cannot compute returns a reason (`unavailable`) and the page shows the
  published values with a status line. Computed views return `aggregation: 'none'`: the colour reference is the
  country's computed value (`scaleIndicator()` → `indicatorScale`).
- Options: `viewOptions(context)` ("As published" + each branch's `xxxOption`, null = not offered). Extra inputs:
  `viewNeeds` → `ObservationStore.viewInputs(needs)` (resource `viewExtra`, part of loading and `ready()`); Explore's
  drill-down table goes through the view too (`joinNeeds`). `ViewInputs.context` lets a branch read catalog and content.
- URL (`value-view-url.ts`): `values=published|change|capita|km2&from=<period>&pop=<dataset>/<indicator>` (not `view`:
  God's Eye's camera); `nextValueView` applies a link's view once its options load and keeps a view the reader picked;
  `valueViewNotice` for bad links. `lx-value-view-control`: kinds + the chosen option's `choices` select; hidden while
  only "As published"; disabled on a bivariate map (published only).
- Change (`value-view-change.ts`): "Change since …" + "Since" (earlier periods); `percentChanges`, base ≤ 0, missing end
  or gap at either end left out and counted ("1 place": `placeCount`); one combined flag (`oneFlag`, codes `e/p`,
  labels with periods; `flagLegend` keys by code and label, so `p` can show once per period); CSV
  `value (<label>)`, `value_a (<from>, published)`, `value_b (<to>, published)`; tooltip, Explore's panel (`inputs`,
  trend keeps the indicator's unit) and God's Eye's dossier (`activeNote`) name both inputs. Band rank hidden while
  computed (place files rank published values).
- Per inhabitant / per km² (`value-view-per-capita.ts`): `aggregation: sum` only, never a population/area indicator;
  the level's population period (same year else the latest earlier); a place without it takes its own latest earlier
  one (`placeDenominators`: note, flag, tooltip `describe`, CSV period); scale 1 / 1,000 / 100,000 so the
  median ≥ 1; area = `countryContent.areaIndicators` (latest period); no denominator or 0 → left out and counted.

## Play through time (`components/period-player`, `utils/period-range.ts`)

- Next to the period select: step, play/pause, loop, speed (2/1/0.5 s); Space and ←/→ on the player; polite live
  region. Reduced motion: steps only. Plays oldest → newest from the period shown, only periods where the view holds.
- The page's `periodPlay()` loads the years one by one (progress), capped by `PLAY_CAP` (12 year files / 750,000 values
  from the manifest counts). `scaleRange` (`PlayScale`): every measured value of the range and the country's value in
  the last period as reference; legend "colours fixed over …" (a total adds "average of every year played"); clears on any change made outside the player. URL keeps
  only `period`. God's Eye bivariate: steps only.

## Take-away (D7)

- `lx-image-export`: `[target]` offers `exportImage()` (map: read the canvas in a `render` event, no
  `preserveDrawingBuffer`; line/scatter/3D charts) or is a card element (place page, `utils/card-image.ts`); footer from
  `utils/image-credits.ts` (`layoutFooter`; `data-footer` test hook); a refused canvas read gives a CORS notice. Images
  ≤ 4,096 px high (`fitScale`: the scale drops, the footer says so); card columns never below their widest word; drawn
  on the theme's surface (`chartInk(theme)`). `/embed/map?theme=light|dark` (default: the system's; never stored).
- Place page print (`@media print` in `place-page` and `shell` SCSS): headline values, values by category, gaps,
  sources; a `.print-only` colophon (date, page URL).
- `/embed/map` (`components/embed-map`, rendered outside the shell by `App`/`isEmbedUrl`): Explore's parameters incl.
  the value view, map, legend, credits, compact disclaimer, absolute "View on" link; no cookies or tracking. Snippet
  (`utils/embed.ts`) on About, "Embed a map". Host: only `/<lang>/embed/*` may be framed (roadmap workstream E).

Explore remembers the query it last wrote (`written`, `fromOutside`), so the router's late echo doesn't undo a quicker
change (N then P); its URL also holds `category` and `tab=uat` (defaults left out, bad values give a notice).

## Dashboard (D10, `components/dashboard`, `utils/dashboard-*.ts`)

- Category tiles (datasets, indicators, latest period; "Datasets and places" per level; link to `datasets?category=<id>`), biggest
  movers (featured indicators at the coarse map level, `moverPeriods`: latest vs the one before, a month or quarter vs
  a year earlier; `percentChanges`, "(computed)", better/worse only with a direction),
  newest datasets (version date), "Recently changed", rankings, freshness. Area `dashboard`.
