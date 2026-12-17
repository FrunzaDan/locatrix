# Sources/Eurostat: regional statistics

Eurostat's JSON-stat API for NUTS 2 and NUTS 3 tables: `EurostatRegionalBuilder` builds one dataset per spec of kind
`eurostat-regional` (e.g. `ro-gdp-nuts3`). A new table is a spec file; no code.

## Sources

- `eurostat` - European Commission, Eurostat - `eurostat-reuse` (commercial use allowed).

## Known source defects

- JSON-stat `status` becomes the flag; a code without a label is kept and warned (`source.flag_unknown`).
- Eurostat `b` is a series break (`seriesBreak: true`).
- Employment by sector ends one year before its total, so some shares lack the last year (noted in the spec).
