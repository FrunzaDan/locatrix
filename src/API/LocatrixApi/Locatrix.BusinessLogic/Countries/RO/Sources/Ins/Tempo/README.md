# Ins/Tempo: TEMPO matrices and the population series

## What it is

INS's TEMPO online statistics. `TempoClient` fetches matrices (retries HTTP 5xx twice, 5 s then 10 s). Spec kinds
`tempo-locality` and `tempo-county` build datasets from spec files; two builders make the population series. Sources:
`ins-tempo`, `ins-siruta` (see [Ins](../README.md)).

## Builds

`ro-population-uat` (POP107D, from 1992), `ro-population-age-uat`, and every `tempo-locality` (34) and `tempo-county`
(21) spec; ratios such as `ro-population-age-structure`.
Every indicator names its matrix as `table` (ADR-0084) with the classic interface's page for it
(`TempoClient.Table`; the newer interface on port 8077 has no link to one matrix).

## Known source defects

- The pivot omits zeros: 0 only for listed localities when the county total matches. A dimension without "Total" is
  summed only if named in `SumOver`. A comma in a label comes as a space (SAN102C). An indicator with no national
  value is reported (`source.no_values`).
- The pivot can hang for hours or answer an empty 200 (2026-12-03 to 05). Matrix shape is checked; county sums are
  published only when complete. Queries over 20,000 cells are split by category, then year.
- `firstYear` defaults to 2015 (most specs take the matrix's first, 1990-2000). Before 2015 a 0 is set only from the
  UAT's first row.
- Towns-only matrices (GOS102A-105A, "Municipii si orase"): per-inhabitant ratios exclude counties and the country.
- ART101B `ro-libraries-uat`; SCL101C `ro-education-units-uat` (primary and lower secondary combined before 2013);
  ART112A `ro-spectators-uat` (about 105 localities; sparse levels warn on coverage).
- Series breaks INS states in words get a flag via the spec's `seriesBreaks` (ADR-0031): LOC101B/LOC103B
  `census_rebased` on 1991, 2001, 2011, 2021 (ratios carry it); POP304B/305B `reference_date_changed` on 2001. No
  per-locality migration balance (county only, POP303B). SCL103D from 1992 (Y = school year Y/Y+1).
- Justice (`Specs/safety/`): "Mun. Bucuresti -incl. SAI" (JUS109A/JUS107B to 2002, JUS104C/JUS107A to 2001) maps to
  RO32. Rates use population by domicile 2003-2011, resident from 2012. TFT0522 starts 1 Feb 2014 (2014 = 11 months).
- Private land ownership (2010+, `ro-uat-land-fund`) needs a non-Total extra dimension the kind lacks.
- POP107D: where a county has UATs without a value (created later), INS's TOTAL row is published
  (`value.ins_total_used`); complete sums are checked against it.
- Population by age: 18 five-year groups + men + women, all 19 ages x 3 sexes per query. A missing cell is 0 only when
  the groups add up to the place's total; counties and country = INS's TOTAL rows, checked.
- County matrices: counties and "Regiunea X" matched by name; macroregions not published. "Mun. Bucuresti -incl. SAI"
  = Bucharest + Ilfov (TAN0131 always, PNS101D to 1996, POP206C 1994-1995) goes to RO32 via `places`. A 0 only for
  whole-number `sum` indicators when the TOTAL matches. PNS102D is in old lei before 2005 and POP206C uses ICD-9
  before 1994 (both published from the later year); TRN104F counts light accidents only from 2005 (break flag).
  Codes may have 4 digits (TAN0131).

## Adding to it

A matrix: a `tempo-locality` or `tempo-county` spec; no code. A county matrix with a second category (SCL109B) uses
`fixed` in one file per dimension (`ro-graduates-county`, `ro-graduates-form-county`).
The levels × forms cross (`ro-graduates-level-form-county`) names the level in `option` and the form in the indicator's own
`fixed` (it replaces the file's `fixed` for that dimension); one query per matrix and set of fixed options.
