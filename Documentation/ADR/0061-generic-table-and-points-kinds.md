# ADR-0061: Generic `table` and `points` spec kinds (new data without code), kept deliberately small

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0031 and ADR-0013. Watches risk R-14 (spec files growing into a
home-made language).

## Decision
- Two declarative kinds with closed schemas in `Sources/Tabular/`: `table` (a CSV/XLSX/XLS/ODS mapped to places,
  periods and indicators) and `points` (a CSV with latitude/longitude or GeoJSON points as an overlay). Members:
  `Sources/Tabular/README.md` and `ai_docs/pipeline/spec-kinds.md`.
- Not allowed: expressions, computed columns, joins, conditionals; anything needing them stays a bespoke builder.
  Every new member needs an amendment here.
- Input is an https `url` or a CKAN package resource whose licence id is checked every build. Unmatched places, bad
  numbers and empty files are reported, never dropped.
