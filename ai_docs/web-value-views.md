# Web: value views (ADR-0030 + amendments)

## What it is

Values computed in the browser from published ones, offered next to "As published" on Explore, God's Eye and
`/embed/map`: change, difference, per inhabitant, per km² (`shared/analytics/value-view*.ts`). Page context: [web-views](web-views.md).

## How it works

- Explore and God's Eye read the main indicator only through `viewValues(view, inputs)` → `ViewedValues` (values, one
  `flag(id)`, `countryValue`, `label`, unit, decimals, `aggregation`, `csvColumns`, `notes`, optional `describe(id)`).
  Published = what the index holds; a branch that cannot compute returns a reason (`unavailable`) and the page shows the
  published values with a status line. Computed views return `aggregation: 'none'`: the colour reference is the
  country's computed value (`scaleIndicator()` → `indicatorScale`).
- Options: `viewOptions(context)` ("As published" + each branch's `xxxOption`, null = not offered). Extra inputs:
  `viewNeeds` → `ObservationStore.viewInputs(needs)` (resource `viewExtra`, part of loading and `ready()`); Explore's
  drill-down table goes through the view too (`joinNeeds`). `ViewInputs.context` lets a branch read catalog and content.
- URL (`value-view-url.ts`): `values=published|change|diff|capita|km2&from=<period>&pop=<dataset>/<indicator>` (not `view`:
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
  median ≥ 1; no denominator or 0 → left out and counted.
- Denominators (ADR-0057, `shared/indicators/indicator-concepts.ts`): from the catalog's `concept`. `populationsAt(datasets, country,
  level, period)`, best first: holds the value's year (else latest earlier), resident before domicile, published before
  partial/stale, catalog order; `areaAt` = `area.km2` (latest period). An indicator with a concept is never divided.
  Explore's drill-down replaces a population the fine level lacks with the level's best one and says so
  (`ViewedValues.notice`, `.drill-notice`, CSV notes); the map keeps `pop=`.
- Difference (wave 13, `value-view-difference.ts`, ADR-0030 amendment): `values=diff&from=<period>`, value(b) −
  value(a) in the indicator's unit (`pp` for percentage units: `percent`, `%`, `% of …`). Offered for `aggregation:
  none` and modelled indicators (sums keep the % change; a modelled indicator gets no % change, so the difference takes
  its place). A missing end, a coverage gap or a series break at either end is left out and counted in the notes. Colour
  reference: the country's difference, else the mean of the places shown; legend "Difference a–b (computed)"; CSV
  `value_a`, `value_b`; a 0 difference reads "no change".

## Gotchas / conventions

- Place files rank published values only, so a computed view hides the band rank.
- A new view: a `xxxOption`/`xxxNeeds`/`xxxValues` file, its kind in `value-view-url.ts`, its own i18n area.
