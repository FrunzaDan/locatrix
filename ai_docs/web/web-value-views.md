# Web: value views (ADR-0030)

Read when: you change a computed view of values (change, per inhabitant and so on).
Last verified: 2026-12-25, 1c49b69d

## What it is

Values computed in the browser from published ones, offered next to "As published" on Explore, God's Eye and
`/embed/map`: change, difference, per inhabitant, per km² (`shared/analytics/value-view*.ts`).

## How it works

- Pages read the main indicator only through `viewValues(view, inputs)` → `ViewedValues` (values, flag, country
  value, label, unit, csv columns, notes). A view that cannot compute returns `unavailable`, and the page shows
  published values with a status line. Computed views are labelled "(computed)" and colour against the country's
  computed value.
- Options: `viewOptions(context)`; extra inputs through `viewNeeds` → `ObservationStore.viewInputs`.
- URL (`value-view-url.ts`): `values=published|change|diff|capita|km2&from=<period>&pop=<dataset>/<indicator>`.
- Change: % change since a period; base ≤ 0, missing end or gap left out and counted. Offered for sums.
- Difference: b − a in the unit (`pp` for percentages); for `aggregation: none` and modelled indicators; a
  gap at either end left out and counted; 0 reads "no change".
- No change across a break in the series (ADR-0106): `series-breaks.ts` decides for every view (after the earlier period, up to and
  including the later one; a flag on the start is no break). The periods between load only when the dataset has a break flag. All
  places broken: the published values + `ViewedValues.broken` (text, nearest start).
- Per inhabitant / per km²: `sum` indicators only, never a population or area indicator; scale 1 / 1,000 / 100,000.
- Denominators (ADR-0057, `shared/indicators/indicator-concepts.ts`): from the catalog's `concept`; `populationsAt`
  prefers the value's year, resident before domicile, published before partial; `areaAt` = `area.km2`.

## Gotchas / conventions

- Place files rank published values only, so a computed view hides the band rank.
- A new view: an `xxxOption`/`xxxNeeds`/`xxxValues` file, its kind in `value-view-url.ts`, its own i18n area.
- `dataset.periods` may hold a year published only for the country: check the outline at the level.
