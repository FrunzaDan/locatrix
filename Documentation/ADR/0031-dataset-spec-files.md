# ADR-0031: Datasets of a known kind are JSON spec files, checked at start-up, with their Romanian inline

**Status:** Accepted (owner decision O5, 2026-12-04). Kinds later moved to a registry (ADR-0060).

## Context
37 datasets were instances of three generic builders (TEMPO locality matrices, Eurostat regional tables, ratios),
defined as C# records registered by hand, with their Romanian kept apart. The owner decided a new dataset of a known
kind is a file, not code. YAML would need a new package.

## Decision
- **Where**: `Countries/<CC>/Specs/<category>/<dataset-id>.json`, embedded. File name = dataset id (prefixed
  `<cc>-`); folder = category.
- **Kinds**: `kind` names the generic builder (`tempo-locality`, `eurostat-regional`, `ratio`; more by amendment).
  Bespoke sources stay C#.
- **Period rules are named** (`same-year`, `next-year`, `year-of-quarter`, `school-year-ending-in`,
  `school-year-population`) and implemented once with tests; `excludePlaces` keeps country codes in the country's files.
- **Texts**: every text `{"en": "…", "ro": "…"}`; every catalog language required; the `catalog-texts` step
  (ADR-0029) adds them as Locatrix's wording.
- **Validation at start-up**: every spec is deserialised strictly (unknown, missing or duplicate members refused) and
  checked; any problem throws `InvalidDataException("Dataset spec <file>: …")` before any download.
- **Schema**: `Specs/dataset-spec.schema.json` (draft 2020-12) for editors; `SpecSchemaTests` keeps it equal to the
  records.

## Consequences
- A TEMPO, Eurostat or ratio dataset is one reviewable file; converted datasets published byte-identical output.
- A broken spec stops the whole build at start-up.

## Amendments
- **2026-12-04, wave 9.** `seriesBreaks` (a list of `{year, code, label}`) replaces `seriesBreak` (needed by
  `ro-dwelling-stock`, rebased on four censuses); towns-only TEMPO matrices ("Municipii si orase") are accepted.
- **2026-12-04, wave 10, ratio inputs checked at start-up.** Every builder declares its indicator ids
  (`IndicatorIds`); `RatioInputCheck` checks every ratio input before any download (CLI exit 2). The runner fails a
  step that publishes an undeclared indicator.
- **2026-12-04, wave 14, two more kinds.** `tempo-county` (TEMPO by county with INS's own rows; regions summed only for
  `sum` indicators) and `point-count` (ADR-0045). TEMPO matrix codes may have four digits (`TAN0131`).
