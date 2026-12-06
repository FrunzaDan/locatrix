# Products/Content: country content as published data

## What it is

`ContentStep` (ADR-0063): each pack's `ICountryPack.ContentFolder` (`Countries/RO/Content/`) holds `dashboard.json`
(stat tiles, rankings, level plurals, coverage words, the place-name collation), `correlations.json` (Analytics →
Correlation examples) and `groups.json` (Analytics → Groups examples), with texts `{en, ro}`. `ContentFiles` reads them
strictly; `ContentChecks` checks each entry (texts in every catalog language, known mode, theme, line, grouping, and
every dataset, indicator, level and period against the build's catalog). An entry with a problem is left out and
reported as an error (`content.invalid`), naming the file and the entry. The rest is written to `content/<CC>.json`
(dashboard and level words, named by the catalog's country entry `content`) and `content/<CC>.examples.json` (the
examples, loaded by Analytics only).

## Sources

None of its own: editorial texts about published indicators. Every value the app shows comes from the datasets.

## Builds

The report step `content`, a dependent of every dataset an entry names; `content/<CC>.json` and
`content/<CC>.examples.json`. Unchanged content keeps its version.

## Known source defects

None.

## Adding to it

A new example or tile: one entry in the country's file, validated by `dashboard.schema.json`,
`correlations.schema.json` or `groups.schema.json` (this folder). No code; the texts ask and point, never state a
result or a number. Build `--only content` and read the build report for left-out entries.
