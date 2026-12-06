# Products/Checks: two-source checks

## What it is

`ChecksStep` (ADR-0042): each pack's `ICountryPack.ChecksFile` (`Countries/RO/checks.json`) is run over the published
datasets it names (`ChecksLoader`, `CheckDeclarations`, `TwoSourceCheck`) and written to `checks.json` with one `info`
issue per finding (code `two-source`). The rules are in `ai_docs/two-source-checks.md`.

## Sources

None of its own. It compares two published datasets for the same fact.

## Builds

The report step `checks` and `checks.json`.

## Known source defects

None of its own; a finding is information, never a correction of a value.

## Adding to it

A new check: one entry in the country's `checks.json`, validated by `Core/Specs/checks.schema.json`. No code.
