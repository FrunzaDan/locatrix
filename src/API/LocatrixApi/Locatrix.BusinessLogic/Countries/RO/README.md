# Countries/RO: Romania

## What it is

Everything specific to Romania (ADR-0032, ADR-0059). `RomaniaPack` (an `ICountryPack`) loads SIRUTA from data.gov.ro,
counties from HDX COD-AB, development regions dissolved from them (ADR-0035) and UATs from ANCPI;
`RomaniaCatalogContent` holds its words and headline indicators.

| Folder | What |
|---|---|
| [Geography](Geography/README.md) | SIRUTA, boundaries, UAT name matching |
| [Sources](Sources/README.md) | one module per publisher (27) |
| `Specs/<category>/` | spec files, one per dataset (`ai_docs/pipeline/pipeline-specs.md`) |
| `Content/` | dashboard words and Analytics examples (`Products/Content`) |
| `scenes.json`, `checks.json` | map scenes; two-source checks (`ai_docs/pipeline/two-source-checks.md`) |
| `Text/` | `RomanianNumber` |

Source defects live in each publisher's README.

## Adding to it

A new publisher: see [Sources](Sources/README.md); its builders implement `IRomaniaSpecific`
(`CountryNeutralityTests`). A new dataset of an existing kind: a spec file. A new country: a sibling
`Countries/<CC>/` with its own pack; nothing in `Core/` names it.
