# Products/Content: country content as published data

`ContentStep` (ADR-0063) reads each pack's `ContentFolder` (`Countries/RO/Content/`): `dashboard.json`,
`correlations.json`, `groups.json`, `gaps.json` and `events.json` (key events on time charts, ADR-0093), texts
`{en, ro}`. `ContentChecks` checks every entry against the
build's catalog; a bad entry is left out and reported (`content.invalid`). Writes `content/<CC>.json` and
`content/<CC>.examples.<language>.json`.

No source of its own: editorial texts about published indicators. Texts ask and point, never state a result or a
number. Build `--only content` and read the report for left-out entries.
