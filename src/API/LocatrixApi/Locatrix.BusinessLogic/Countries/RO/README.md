# Countries/RO: Romania

## What it is

Everything that is specific to Romania (ADR-0032, ADR-0059): the pack, the geography, its publishers, its specs and its
words. `RomaniaPack` (an `ICountryPack`) loads SIRUTA from data.gov.ro, counties from HDX COD-AB, development regions
dissolved from them (ADR-0035) and UATs from ANCPI; `RomaniaCatalogContent` holds its words and headline indicators.

## Folders

| Folder | What | README |
|---|---|---|
| `Geography/` | SIRUTA, boundaries, UAT name matching | [Geography](Geography/README.md) |
| `Sources/<Publisher>/` | one module per Romanian publisher (21; `Ins` has `Census` and `Tempo`, `Mdlpa` has `LocalBudgets`) | [Sources](Sources/README.md) |
| `Specs/<category>/` | dataset spec files (JSON), one per dataset of a spec kind | `ai_docs/pipeline-specs.md` |
| `Text/` | `RomanianNumber` | |
| `scenes.json`, `checks.json` | the pack's map scenes and two-source checks | `ai_docs/two-source-checks.md` |
| `Content/` | dashboard, level words, correlation and Groups examples (`{en, ro}`), published by the `content` step | `Products/Content/README.md` |

## Known source defects

Kept in the module that reads the source: see [Sources](Sources/README.md).

## Adding to it

A new publisher: a folder under `Sources/` (module class, `*.source.json`, README, one line in `PipelineModules.All`);
its builders implement `IRomaniaSpecific`, so they run against this pack (`CountryNeutralityTests` checks it). The pack
also gives the global sources Romania's words (ANCPI's UAT polygons, INS, the census-grid neighbours, the LMI register).
A new dataset of an existing kind: a spec file under `Specs/<category>/`. A new country: a sibling `Countries/<CC>/` with
its own pack; no file in `Core/` names it.
