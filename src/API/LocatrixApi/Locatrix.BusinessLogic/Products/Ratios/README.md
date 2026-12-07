# Products/Ratios: ratios of indicators

## What it is

The `ratio` spec kind (ADR-0012). A spec names numerator and denominator inputs, each one indicator or a signed sum, and
the formula shows every term. `RatioDatasetBuilder` builds one dataset per spec file; `RatioKind` reads and checks the
file; `RatioInputCheck` checks the inputs against the pipeline's builders at start-up (through
`RatiosModule.CheckInputs`) and `RatioPeriods` aligns periods.

## Sources

None of its own. A ratio inherits the sources and the licence of its inputs (ODbL for OpenStreetMap inputs).

## Builds

One dataset per spec of kind `ratio` (57 today, `ro-*-per-capita`, `ro-*-shares`, `ro-osm-*-per-10k`, ...):
`grep -l '"kind": "ratio"' Countries/*/Specs/*/*.json`.

## Known source defects

- A ratio carries an OSM numerator flag only if its spec's `carriedFlags` names it (others are reported).
- Per-inhabitant ratios come in pairs: per resident (Eurostat `ro-population-nuts3`, 1 January of the same year) and per
  inhabitant by domicile (INS `ro-population-uat`; a 31 December stock takes 1 January of the next year).
- Towns-only matrices give ratios that exclude counties and the country; see [Ins/Tempo](../../Countries/RO/Sources/Ins/Tempo/DEFECTS.md).

## Adding to it

A new ratio: a spec file of kind `ratio` in `Countries/<CC>/Specs/<category>/`, with its notes in both languages. No code.
