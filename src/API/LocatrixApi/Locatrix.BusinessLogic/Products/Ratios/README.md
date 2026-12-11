# Products/Ratios: ratios of indicators

The `ratio` spec kind (ADR-0012): numerator and denominator are one indicator or a signed sum, and the formula shows
every term. `RatioDatasetBuilder` builds one dataset per spec; `RatioInputCheck` checks inputs at start-up;
`RatioPeriods` aligns periods (`year-of-month`, analytics wave: "2025-08" takes the denominator of 2025). A ratio inherits its inputs' sources and licence (ODbL for OSM inputs).

Builds: 67 specs of kind `ratio` (`ro-*-per-capita`, `ro-*-shares`, `ro-osm-*-per-10k`, ...).

## Known source defects

- An OSM numerator flag is carried only if the spec's `carriedFlags` names it (others are reported).
- Per-inhabitant ratios come in pairs: per resident (Eurostat `ro-population-nuts3`) and per inhabitant by domicile
  (INS `ro-population-uat`); see [Ckan](../../Sources/Ckan/README.md).
- Towns-only TEMPO matrices give ratios without counties and country; see
  [Ins/Tempo](../../Countries/RO/Sources/Ins/Tempo/README.md).

Adding: a spec of kind `ratio` in `Countries/<CC>/Specs/<category>/`, notes in both languages. No code.
