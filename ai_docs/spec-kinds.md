# Spec kinds and declared checks

## What it is

The known spec-file kinds (ADR-0031): one JSON file per dataset, no C#, read by a generic builder; and the `checks`
block some kinds take (ADR-0055). The steps around them: [pipeline-specs](pipeline-specs.md).

## Kinds

- a TEMPO "by [category,] county and locality" matrix
  (`tempo-locality`), an annual Eurostat NUTS table (`eurostat-regional`), ratios of published indicators (`ratio`) or
  OSM elements counted per UAT (`osm-count`: `match`/`except` tag conditions, `mergeNested`; ADR-0036), a TEMPO "by
  [category,] county" matrix (`tempo-county`, wave 14: INS's own country, region and county rows; regions without an
  INS row summed from complete counties, `sum` only; `places` maps a label naming no county, e.g. "Mun. Bucuresti
  -incl. SAI" → RO32, with a published note; annual periods only) or the points of an overlay counted per UAT and
  year (`point-count`, ADR-0045: `overlay`, `dateProperty` or `snapshotPeriod`, filters `equals`/`in`/`atLeast`/
  `atMost` checked at start-up against the overlay's `IDeclaredOverlayProperties`, each value named in the
  description; `zero` `none-recorded` or `coverage-gap` + `zeroLabel`; a dependent of its overlay; points outside
  every UAT reported). TEMPO limits: `yearOption: "Anul"` reads only the yearly options of a mixed "Perioade" dimension
  (SOM101E: the year's value is December's); without it, a period dimension whose options do not each name one year
  stops the build. `tempo-county` takes a category right after the place dimension (TFT0522); `eurostat-regional` has
  `notes` and per-indicator `seriesBreaks`; ratios have `denominatorPlacesOnly` and the period rule
  `ins-school-year-label` ("2024" → "2024-2025"). Only the first unit option of a matrix is read (LOC108B floor area):
  copy a neighbour in `Countries/<CC>/Specs/<category>/<dataset-id>.json` (format: `Specs/dataset-spec.schema.json`;
  every text `{"en": …, "ro": …}`; period rules `same-year`/`next-year`/`year-of-quarter`/`school-year-ending-in`/
  `school-year-population` + optional `fromYear`), then step 4. A bad file stops the build at start-up, naming it.
  Eurostat: `geoLevels` picks the NUTS codes asked for; an indicator may fix extra dimensions (`filters`, e.g.
  `{"sex": "F", "age": "Y65"}`; every indicator of the file names the same ones) and keep negative values
  (`allowNegative`); a dimension the response has with several codes and the spec does not fix stops the step.
  `gtfs-static` (ADR-0054, wave 17): `feeds` (source id, name, operator, url, site, licence, attribution, `checked`)
  and `partialLabel`; each feed is its own `SourceInfo` (`GtfsFeedSources`); served stops placed by `UatPlacing`;
  `transit_stops`, `transit_routes`, `transit_departures_weekday` for UATs with a stop only, county/country flagged
  `feed_places_only` unless complete. Average weekday = per trip, its running Mon–Fri dates over the feed's calendar
  span ÷ all Mon–Fri dates of the span; a trip's last call and `pickup_type` 1 are not departures; an expired feed is
  left out (`gtfs.expired`). Period = the build's year. No `checks` block yet.

## Declared checks

- a `tempo-locality`, `tempo-county`, `eurostat-regional` or `ratio` file may have a
  `checks` block (`sumsTo` from/to levels, `range` min/max, `coverage` level/atLeast, `noRepeatedPeriod` level;
  `indicators`, `severity` (default warning), `comments` for reviewers, never published). `Specs/SpecChecks` runs
  them in `PipelineRunner` after the builder, before publishing: issues `check.sums` / `check.range` /
  `check.coverage` / `check.repeated-period`, values never changed. Sums compare only where every part has a value
  (the rest: one info issue); coverage looks only between the level's first and last period (a longer national
  series is no gap). Never loosen a check that fails today; say in `comments` why one is not declared.
