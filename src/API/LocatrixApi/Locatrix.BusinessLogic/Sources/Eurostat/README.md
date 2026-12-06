# Sources/Eurostat: regional statistics

## What it is

Reads Eurostat's JSON-stat API for regional tables (NUTS 2 and NUTS 3) and builds one dataset per spec file of kind
`eurostat-regional`. `EurostatRegionalBuilder` fetches, `JsonStatReader` parses, `EurostatFlags` turns Eurostat status
codes into Locatrix flags. Its module class registers the builder and the kind.

## Sources

- `eurostat` (`eurostat.source.json`) - European Commission, Eurostat - `eurostat-reuse` (commercial use allowed).

## Builds

One dataset per spec of kind `eurostat-regional` (19 today, e.g. `ro-gdp-nuts3`, `ro-population-nuts3`,
`ro-life-expectancy-nuts2`). List them: `grep -l '"kind": "eurostat-regional"' Countries/*/Specs/*/*.json`.

## Known source defects

- JSON-stat `status` becomes `Observation.Flag`; labels come from `extension.status.label` into
  `DatasetDraft.FlagLabels`. The publisher lists them in the catalog and warns `source.flag_unknown` for a code without
  a label (kept, not dropped).
- Codes the source defines as a series break (`DatasetDraft.SeriesBreakFlags`; Eurostat `b`) get `seriesBreak: true`.
- Eurostat's employment by sector ends one year before its total, so some shares have no value for the last year (noted
  in the spec).

## Adding to it

A new table: add a spec file of kind `eurostat-regional` in the country's `Specs/<category>/`. New code needs no folder.
