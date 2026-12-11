# Products/Content: country content as published data

`ContentStep` (ADR-0063) reads each pack's `ContentFolder` (`Countries/RO/Content/`): `dashboard.json` (stat tiles,
rankings, level words, coverage words, collation), `correlations.json`, `groups.json` and `gaps.json` (Analytics
examples), texts `{en, ro}`. `ContentChecks` checks every entry against the build's catalog (languages, modes,
datasets, indicators, levels, periods); a bad entry is left out and reported (`content.invalid`).

It writes `content/<CC>.json` (dashboard, level words, the headline indicators, ADR-0065; `gaps` only when the country
has `gaps.json`, ADR-0070) and `content/<CC>.examples.<language>.json` per catalog language. Stale examples files are
deleted; unchanged content keeps its version.

No source of its own: editorial texts about published indicators. Every value shown comes from the datasets.

Adding: one entry in the country's file (schemas in this folder). Texts ask and point, never state a result or a
number. Build `--only content` and read the report for left-out entries.
