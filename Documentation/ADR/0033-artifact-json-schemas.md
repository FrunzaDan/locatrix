# ADR-0033: One machine-checked artifact contract: JSON Schemas generated from Locatrix.Domain

**Status:** Accepted (2026-12-04). Wave 8, agent J; roadmap workstream B, item 5.

## Context
The published-file contract (ADR-0009, `ARCHITECTURE_AND_DESIGN.md` §6) lived twice: the `Locatrix.Domain` records
(C#) and `src/UI/src/app/interfaces/*` (TypeScript), kept in sync by hand. Several files are written by hand, not
by serialising a record: observation rows as arrays, the credits as top-level members in a fixed order
(`Publishing/PublishedCredits`), the GeoJSON and the bounds files. Nothing checked that the published files, the C#
and the TypeScript agree. Published bytes and versions must not change.

## Options
1. **Schemas written by hand**: a third copy, and the one most likely to drift.
2. **Schemas generated from the C# records** with .NET's built-in `System.Text.Json.Schema.JsonSchemaExporter` (no
   NuGet), plus hand-written parts where the publisher writes by hand. Chosen.
3. **Validation**: (a) `ajv` (MIT) as a dev dependency in the web tests; (b) a small validator in the .NET tests for
   the subset of JSON Schema used. Chosen: (b). No dependency, and .NET reads 340 MB of JSON faster than jsdom.
4. **TypeScript**: (a) replace the hand-written interfaces with generated ones; (b) generate the types and check the
   hand-written interfaces against them at compile time. Chosen: (b). The app's interfaces keep their wording and the
   leniency they need for older files (optional credits, `boundarySources?`), and components do not change.

## Decision
- **Schemas** (draft 2020-12) in `schema/` at the repository root, one per artifact kind: `catalog`, `entities`,
  `bounds`, `boundaries`, `observations` (one file), `observations-manifest`, `observations-year`,
  `overlay-features`, `build-report` (`*.schema.json`). `dotnet run --project src/API/LocatrixApi/Locatrix.Cli --
  schema` rewrites them (`--check` only compares). Code: `Locatrix.Cli/Schema/` (`ArtifactSchemas`, `SchemaBuilder`,
  `DocComments`, `SchemaCommand`).
- **Generated parts**: every record becomes a named `$defs` entry, closed (`additionalProperties: false`), serialised
  as published (web defaults, camelCase). A member is required unless the writer leaves it out when null
  (`JsonIgnore(WhenWritingNull)`, or every member of the files written without nulls); such a member is then never
  null. Descriptions come from the Domain doc comments (`GenerateDocumentationFile` in `Locatrix.Domain.csproj`).
  Value lists come from the Domain's constant classes (`GeoLevels`, `DatasetStatus`, `Aggregation`, …), so adding a
  constant changes the schema. Added by rule: version, period, year and hash patterns, bbox and size-domain lengths,
  severity 1–3, CLDR plural categories as `counts` keys.
- **Hand-written parts** (C# in `ArtifactSchemas`): observation rows (`prefixItems`: indicator, place, period, value,
  optional flag), the two column layouts, the credit members (copied from the generated `ArtifactCredits`), the
  manifest's `coverage`/`earlier`, GeoJSON (Point, Polygon, MultiPolygon) and the bounds file.
- **Checks in .NET** (`Locatrix.Tests/Schema/`): the committed schemas equal what the command writes (the message says
  to run it). Every published file (not `*.pmtiles`) is validated by `JsonSchemaValidator`, which refuses any keyword
  outside the subset it checks. Cross-file rules a schema cannot express are checked too: manifest parts (path, year,
  columns, row count, hash, periods), catalog counts and versions, and overlay properties (declared, of their kind).
  All 307 files, in parallel, in about 3.5 s alone, adding about 2 s to the suite.
- **TypeScript**: `npm run schema:types` (`src/UI/scripts/generate-interfaces.mjs`, no dependency, formatted with the
  project's Prettier) writes `src/app/interfaces/generated/artifacts.ts`. `interfaces/contract.ts` asserts for each
  pair that the generated type is assignable to the hand-written one and that both name the same members. The
  hand-written files re-export the value unions (`DatasetStatus`, `GeoLevel`, …) from the generated file.
  `npm run schema:check` fails on a stale generated file, then type-checks the contract. It is run by `build-test.sh`,
  and `ng build` checks `contract.ts` too.

## Consequences
- Changing a Domain record or its doc comment means `locatrix schema`, then `npm run schema:types`. The tests name
  both commands. A new published file kind needs a schema, or the validation test fails on that path.
- Found and fixed: yearly files were typed as `ObservationsArtifact` (with a `version` they do not have). They now
  have their own `ObservationsYearPart`. Three `CountryInfo` doc comments were attached to nothing. Periods also take
  the school-year form `2025-2026` (documented). No published file broke the schemas, and no publishing code changed.
- `schemaVersion` stays 1: nothing published changed.
- Open: the schemas could be published next to the data for outside readers. The `.pmtiles` archives are not covered.
