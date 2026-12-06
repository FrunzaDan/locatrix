# ADR-0060: Spec-kind registry, and sources as data files

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0031 (how kinds are added) and ADR-0032 (source descriptors in
the pack).

## Context
- A new spec kind touches five places: `DatasetSpecKinds`, the loader's `switch` (whose `default:` silently means
  "ratio"), `DatasetSpecs`' typed lists, a file record and the DI file. The per-kind checks live in one 820-line loader.
- `SourceRegistry.cs` holds 53 hand-written `SourceInfo` fields (692 lines, ~25 wave anchors); a licence is code.
- Several "specs" are C# lists (census tables, local-budget lines, RoAdapt parameters, election types) although they
  are data.

## Options
1. Keep the switch. 2. **`ISpecKind` per kind (read + check one file, add its builders), a registry list, per-kind
   checks next to the kind; sources as schema-checked JSON next to their module or pack.** 3. Reflection discovery of
   kinds and sources.

## Decision
- Option 2. `Specs/ISpecKind` (`Kind`, `Load(json, SpecFileChecker)` → `SpecFileResult` {id, category, spec,
  indicators, checks}, `AddBuilders(services, specs)`), typed base `SpecKind<TFile, TSpec>`, `SpecKindRegistry.All`
  (one line per kind, sorted). The loader keeps only what is common (path, id, category, uniqueness, translations,
  declared checks); `SpecFileChecker` holds the shared checks (texts, indicators, traits, years). An unknown kind is an
  error; no default kind.
- `dataset-spec.schema.json` keeps one `$defs` entry per kind in `oneOf`; `SpecSchemaTests` checks each kind's record.
- Sources: `<id>.source.json` (id, name, publisher, url, licence {id, name, url, commercialUse}, attribution,
  `checked`, research link) in the owning module or pack, loaded and checked at start-up (unique ids, licence and
  attribution present); `SourceRegistry` becomes a lookup over them. Published `sources` stay byte-identical.
- C# lists that are pure data become spec files of their own small kinds; logic stays in C#.

## Consequences
- A new kind = one class + one schema entry + one registry line; a new source = one JSON file.
- The existing seven kinds move to the registry in modularity wave 1 (phase 0 added the seam and keeps the switch
  until they do).
