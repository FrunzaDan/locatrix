# ADR-0061: Generic `table` and `points` spec kinds (new data without code), kept deliberately small

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0031 and ADR-0013. Watches risk R-14 (spec files growing into a
home-made language).

## Context
- 28 builders read a CSV or XLSX from data.gov.ro and map columns to places, periods and indicators with little logic,
  yet each needed C#, tests and a DI line. Simple point layers were the same. A general transformation language
  (joins, expressions) was rejected (R-14).

## Decision
- Two declarative kinds with closed schemas in `Sources/Tabular/`. Not allowed: expressions, computed columns, joins,
  conditionals; anything needing them stays a bespoke builder. Every new member needs an amendment here. Unmatched
  places, bad numbers and empty files are reported, never dropped.
- Shared input (`TabularInput`): an https `url`, or a CKAN `portal`, `package`, `resource` (a regex exactly one
  resource name must match) and `licence` (the package's licence id, checked every build).
- **`table`:** `input` + `period` (`column` or fixed `year`), or `inputs` (one file per period); `format` (csv, xlsx,
  xls, ods; `sheet`, `headerRow`, `delimiter`, `encoding`); `geo` (`column`, `scheme` = `id`, `local-code`,
  `county-code`, `nuts` or `name` + `parentColumn`; `level`; fixed `places`; `sumUp` only where every lower place has a
  value); `indicators` (`column`, the ADR-0031 members, `allowNegative`); `notes`; `checks` (ADR-0055). Headers match
  without case or diacritics; '.' decimals only.
- **`points`:** an overlay spec (`Countries/<CC>/Specs/<category>/<id>.json`): `source`, `input`, CSV with
  `latitude`/`longitude` (optional one-character `delimiter`) or GeoJSON points, `idColumn`, `nameColumn`,
  `properties` (`column`, `id`, `name`, `type` text/number/date/url, `unit`, `decimals`), `coordinateDecimals`,
  `notes`, `period` or `dateProperty`, optional `style` and `tiles`. The overlay fingerprint includes the spec's hash.

## Consequences
- Most new tabular sources become one JSON file; `ai_docs/pipeline-specs.md` has the decision tree.
- Proof (wave M3): no existing builder could be re-expressed without logic (PNRR chargers needed Bucharest sectors and
  county-council rows; others needed computed values), so all stayed C#. First real use: `ro-wastewater-plants`
  (ANAR, Directive 91/271/EEC report 2022, CC BY 4.0, 1,622 points, values checked by hand).
