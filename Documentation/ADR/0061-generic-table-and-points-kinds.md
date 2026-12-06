# ADR-0061: Generic `table` and `points` spec kinds (new data without code), kept deliberately small

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0031 and ADR-0013 (overlays from a spec file). Watches R-14
(spec files growing into a home-made language).

## Context
- 28 builders read a CSV or XLSX from data.gov.ro (CKAN) and map columns to places, periods and indicators with little
  real logic; each new one of that shape still needs C#, tests and a DI line. Simple point layers (a list of stations
  with coordinates) are the same story for overlays.

## Options
1. Keep writing builders. 2. **Two declarative kinds with a closed schema: `table` (file or CKAN resource → geo
   column, period, indicator columns) and `points` (CSV with lat/lon or GeoJSON → overlay with declared properties).**
   3. A general transformation language (joins, expressions): rejected (R-14).

## Decision
- Option 2, in `Sources/Tabular/`. `table`: `source` (source id), input (an https URL, or a CKAN package and resource
  name pattern, optionally one per year), `format` (csv, xlsx, xls through the existing `Text/` readers), sheet, header
  row; `geo` (column + scheme: a place code of the pack, or name + parent name through `GeoMatcher`); `period` (column
  or fixed, the existing period rules); `indicators` (column → id, name/description/unit `{en, ro}`, aggregation,
  decimals, direction/concept/sensitivity/moneyBasis as ADR-0031 files); `checks` (ADR-0055).
- `points`: input as above (CSV lat/lon columns or GeoJSON), declared properties (id, name, kind, unit), style, an
  optional date property and tiles (ADR-0016/0045).
- Not allowed: expressions, computed columns, joins, conditionals. Anything that needs them stays a bespoke builder.
  Every new member of these kinds needs an amendment here. Unmatched places, bad numbers and empty files are reported
  as builders report them (never dropped).
- Proof: 2–3 existing simple builders are re-expressed as `table` files; the C# goes only when the published versions
  are identical.

## Consequences
- Most new tabular sources become one JSON file; `ai_docs/pipeline-specs.md` gets a decision tree (existing kind →
  `table`/`points` → new kind → bespoke builder).

## Amendment (wave M3, 2026-12-06): the members as built
- Shared input (`TabularInput`): `input` = an https `url`, or CKAN `portal` (`^https://[^/]+$`), `package`, `resource`
  (a regex exactly one resource name must match) and `licence` (the package's licence id, checked on every build).
- `table`: `input` + `period` (`column` or a fixed `year`), or `inputs` (one file per period); `format` (`type`
  csv/xlsx/xls/ods, `sheet`, `headerRow`, `delimiter`, `encoding`); `geo` (`column`, `scheme` = `id`, `local-code`,
  `county-code`, `nuts` or `name` + `parentColumn`; `level`; `places` label → place id for fixed labels; `sumUp`, only
  where every place of the lower level has a value); `indicators` (`column`, the ADR-0031 members, `allowNegative`);
  `notes`; `checks`. Headers match without case or diacritics; numbers use '.' decimals only.
- `points`: `source`, `input`, `format` (CSV with `latitude`/`longitude` columns and an optional one-character
  `delimiter`, or GeoJSON Point features), `idColumn`, `nameColumn`, `properties` (`column`, `id`, `name`, `type`
  text/number/date/url, `unit`, `decimals`), `coordinateDecimals`, `notes`, `period` or `dateProperty`, optional `style`
  and `tiles`. A points spec is an overlay spec file at `Countries/<CC>/Specs/<category>/<id>.json`; the overlay step's
  fingerprint includes the spec file's hash.
- Proof result: no existing builder could be re-expressed without logic, so all three C# builders stay. PNRR chargers
  matched 2,298 of 2,299 UAT values but needs the Bucharest sectors, county-council rows and partial county sums
  (R-14); teachers by grade and health-unit history need computed values. The kinds' first real use is new data:
  `ro-wastewater-plants` (ANAR, Directive 91/271/EEC report 2022, CC BY 4.0, 1,622 points, values checked by hand).
