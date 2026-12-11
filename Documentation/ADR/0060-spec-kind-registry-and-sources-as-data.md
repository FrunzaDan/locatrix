# ADR-0060: Spec-kind registry, and sources as data files

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0031 (how kinds are added) and ADR-0032 (source descriptors).

## Context
- A new spec kind touched five places, and the loader's `switch` defaulted silently to "ratio". `SourceRegistry.cs`
  held 53 hand-written `SourceInfo` fields: a licence was code. Some C# lists were pure data.

## Decision
- `Core/Specs/ISpecKind` (`Kind`, `Load(json, SpecFileChecker)`, `AddBuilders`), typed base `SpecKind<TFile, TSpec>`,
  and `SpecKindRegistry`; modules declare their kinds (`IPipelineModule.Kinds`). The loader keeps only what is common;
  `SpecFileChecker` holds shared checks. An unknown kind is an error.
- `dataset-spec.schema.json` has one `$defs` entry per kind in `oneOf`; `SpecSchemaTests` checks each record.
- Sources: `<id>.source.json` (id, name, publisher, url, licence {id, name, url, commercialUse}, attribution,
  `checked`, research link) beside the owning module or pack, checked at start-up (unique ids, licence and
  attribution present); `SourceRegistry` is a lookup over them. Published `sources` stayed byte-identical.
- C# lists that are pure data become spec files of small kinds; logic stays in C#.

## Consequences
- A new kind = one class + one schema entry + one module line; a new source = one JSON file.
