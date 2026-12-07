# Products/Content: country content as published data

## What it is

`ContentStep` (ADR-0063): each pack's `ICountryPack.ContentFolder` (`Countries/RO/Content/`) holds `dashboard.json`
(stat tiles, rankings, level plurals, coverage words, the place-name collation), `correlations.json` (Analytics →
Correlation examples), `groups.json` (Analytics → Groups examples) and `gaps.json` (Analytics → Gaps examples, wave 21),
with texts `{en, ro}`. `ContentFiles` reads them
strictly; `ContentChecks` checks each entry (texts in every catalog language, known mode, theme, line, grouping, and
every dataset, indicator, level and period against the build's catalog; a Gaps example also needs a ranked indicator,
a start before the latest period, and `from`/`change` only with `catchUp`). An entry with a problem is left out and
reported as an error (`content.invalid`), naming the file and the entry. The rest is written to `content/<CC>.json`
(dashboard and level words, named by the catalog's country entry `content`; its KPIs and rankings are the country's
headline indicators, which the catalog no longer carries, ADR-0065) and, once per catalog language,
`content/<CC>.examples.<language>.json` (the examples with plain texts in that language, loaded by Analytics only;
`content/<CC>.json`'s `examples` maps each language to its file; `gaps` is in it only when the country has a
`gaps.json`: an additive optional member of contract v4, ADR-0070). An examples file this run did not write (the one-file
`content/<CC>.examples.json` of before, a language no longer published) is deleted.

## Sources

None of its own: editorial texts about published indicators. Every value the app shows comes from the datasets.

## Builds

The report step `content`, a dependent of every dataset an entry names; `content/<CC>.json` and
`content/<CC>.examples.<language>.json` (English and every embedded translation's language). Unchanged content keeps its
version.

## Known source defects

None.

## Adding to it

A new example or tile: one entry in the country's file, validated by `dashboard.schema.json`,
`correlations.schema.json`, `groups.schema.json` or `gaps.schema.json` (this folder). No code; the texts ask and point, never state a
result or a number. Build `--only content` and read the build report for left-out entries.
