# ADR 0130: A note about some places works in three kinds of files, and stands beside another flag

- Status: accepted (2026-12-26; the owner asked for the warning on Vâlcea's deaths, the form is the agent's)
- Changes: ADR-0129 (where `placeFlags` works, and what happens to a value that already has a flag)
- Extends: ADR-0009 (status flags), ADR-0031 and ADR-0060 (spec kinds), ADR-0061 (`table`)

## Context

Vâlcea county held 1.81–2.10 % of Romania's deaths in every year of 1994–2010, then 1.71 % in 2011, falling to 1.22 % in 2023. In 2025 the share is back
at 1.94 %: 3,301 deaths in 2024, 4,661 in 2025, with a rise in 80 of its 89 localities. Neither its population nor the neighbouring counties moved like
that. The likely reading is that deaths were missing from the count. INS and Eurostat say nothing about it, so the cause is not known.

These deaths are published in six datasets, from three kinds of files: TEMPO by locality, TEMPO by county and Eurostat's regional tables, and the rates
computed from them. ADR-0129 gave place flags to the first kind only, for all indicators of a file, and let a value that already had a flag keep only that
one. A provisional or estimated value of Vâlcea would then have lost the warning.

## Decision

- `placeFlags` works in `tempo-locality`, `tempo-county` and `eurostat-regional`, through one class (`PlaceFlags`).
- A flag may name `indicators` (births stay unmarked) and may cover `placesWithin` a place (a county's localities).
- A value that already has a flag carries both: the codes are joined as `a+b` and the labels as "x, y", the form ratios already used
  (`FlagCodes`). A joined label needs its own Romanian text.
- A ratio passes a carried flag on from inside a joined one.
- The published words say what is seen and that the reason is not known. No value is changed, left out or estimated.
- The flag ends with 2024. Whether 2025 is complete is not known either; the note gives both numbers.

New economy tables needed more members, each open to any file of its kind:

- `tempo-county`: `sumMonths` adds twelve months to a year and leaves out an unfinished year (`source.partial_year`); `continuedBy` takes later years from
  the matrix that replaced this one (`source.continued`); `unitOption` names the unit where a matrix has several; `unplaced` names the source's row for
  values without a county, which count in the national total only (`value.unplaced`).
- `table`: `categories` gives the codes of a class their words.
- `census-table`: `columns` lets an indicator add up several of the table's columns, and leaves the others as checks. INS hides
  very small cells, so a sum over a hidden one is flagged `at_least`; the hidden number is never worked out from the totals,
  although some could be. Layout `regions` reads a table that stops at the counties.

## Consequences

- The regional totals of Sud-Vest Oltenia, and Eurostat's life expectancy for that region, include the same deaths and carry no flag: Vâlcea is one of its
  five counties. The note on the six datasets does not reach them.
- A rank or a comparison still uses the flagged values.
- Any later doubt about some places in one of the three kinds is a few lines in a spec file.
