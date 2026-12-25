# Artifact contract (schemas and generated types)

Read when: you change a C# artifact record, a schema or the generated TypeScript.
Last verified: 2026-12-25, 1c49b69d

## What it is

How the C# artifact records become JSON Schemas and TS interfaces, and how they are checked (ADR-0033). Files:
[database](database.md).

## How it works

- `Locatrix.Domain/*` → `schema/*.schema.json` (`dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema`;
  `--check` only compares; hand-written parts in `Locatrix.Cli/Schema/ArtifactSchemas`) →
  `src/UI/src/app/interfaces/generated/artifacts.ts` (`npm run schema:types`, never edited) →
  `interfaces/contract.ts` checks the hand-written TS against it.
- After changing a record or its doc comment, run both commands. `Locatrix.Tests/Schema` fails on stale schemas and
  on any published file that breaks one; `npm run schema:check` (in `build-test.sh`) on stale TS. After a merge,
  regenerate; never hand-merge generated files.
- `[JsonIgnore]` members live in memory only (e.g. `PublishedCatalog.Texts`): not in schema or TS.
- Contract v5 (ADR-0094; version rules ADR-0063): every file starts with `schemaVersion` (`ContractVersion.Current` = 5;
  a GeoJSON after `type`). Readers accept only 5 and throw on others (those of 4 went on 2026-12-25; after a new
  number, the version before is read for one release); the web checks every file
  (`core/data/contract-version.ts`) and shows a refused one via `lx-view-state`.
- Additive optional members within a version (ADR-0070): absent = none, optional in the schema, `schemaVersion`
  unchanged (e.g. `gaps` in examples, `CountryInfo.transit`, `CountryInfo.searchIndex`, the `gaps/` files and `build-report/<id>.json`, `unitForms` in
  `catalog.json` (English forms) and in the core `catalog-texts/<lang>.json` (that language's), keyed by the English
  unit). Breaking changes bump it: values must then be proven unchanged (ADR-0094, Consequences).
- Read observations only through `ObservationDecoder` (C#) and `core/data/observation-table.ts` (web), transit feeds
  through `core/data/transit-feed.ts`: no other code knows the layouts.
