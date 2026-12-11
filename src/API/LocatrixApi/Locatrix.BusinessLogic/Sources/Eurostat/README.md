# Sources/Eurostat: regional statistics

## What it is

Eurostat's JSON-stat API for NUTS 2 and NUTS 3 tables: `EurostatRegionalBuilder` builds one dataset per spec of kind
`eurostat-regional`; `JsonStatReader` parses; `EurostatFlags` maps status codes to flags.

## Sources

- `eurostat` - European Commission, Eurostat - `eurostat-reuse` (commercial use allowed).

## Builds

22 specs of kind `eurostat-regional` (e.g. `ro-gdp-nuts3`, `ro-population-nuts3`, `ro-life-expectancy-nuts2`).

Every indicator names its dataset code as `table` (ADR-0084) with its data browser page
(`EurostatRegionalBuilder.Table`).

## Known source defects

- JSON-stat `status` becomes the flag, labelled from `extension.status.label`; a code without a label is kept and
  warned (`source.flag_unknown`).
- Eurostat `b` is a series break (`seriesBreak: true`).
- Employment by sector ends one year before its total, so some shares lack the last year (noted in the spec).

## Adding to it

A new table: a spec file of kind `eurostat-regional`. No code.
