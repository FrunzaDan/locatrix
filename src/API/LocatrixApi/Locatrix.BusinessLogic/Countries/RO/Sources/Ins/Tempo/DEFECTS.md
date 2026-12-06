# Ins/Tempo: known source defects

Kept apart from the [README](README.md) to hold its 40-line limit. This file is the only home of these defects.

- The pivot omits zeros: 0 only for listed localities and only when the county total matches. `Option: null` = no category
  dimension (POP201D); a dimension without "Total" is added up only if named in `SumOver`. The pivot writes a comma in a
  label as a space (SAN102C): categories are matched by `NameNormalizer.Key`. An indicator with no national value is
  reported (`source.no_values`).
- `firstYear` per spec (default 2015; most specs take the matrix's first year, 1990-2000). Before 2015 a 0 is set only
  from the UAT's first row (UATs created later have no earlier rows).
- Towns-only matrices (GOS102A-105A) name the locality dimension "Municipii si orase"; their per-inhabitant ratios exclude
  counties and the country. Queries over `MaxCells` (20,000) are split by category, then year.
- ART101B `ro-libraries-uat`, SCL101C `ro-education-units-uat` (localities carry only the combined primary + lower secondary
  level before 2013), ART112A `ro-spectators-uat` (about 105 localities; sparse levels fail coverage checks as warnings).
- The pivot can hang for hours or answer an empty 200 (2026-12-03; again 2026-12-04/05). Matrix shape is checked; county
  sums are published only when complete.
- Series breaks INS states in words (or its census rebases) get Locatrix's flag via the spec's `seriesBreaks` (one code,
  one label; ADR-0031). LOC101B/LOC103B from 1990: `census_rebased` on 1991, 2001, 2011, 2021 (ratios carry it);
  POP304B/305B: `reference_date_changed` on 2001. No per-locality migration balance (county only, POP303B). SCL103D from
  1992 (label Y = school year Y/Y+1).
- Justice (`Specs/safety/`, sensitivity `justice`): JUS109A/JUS107B "Mun. Bucuresti -incl. SAI" until 2002 and
  JUS104C/JUS107A until 2001 are mapped to RO32. JUS rates use the population by domicile 2003-2011 and the resident
  population from 2012. TFT0522 starts on 1 Feb 2014 (2014 = 11 months).
- Private ownership (2010+, `ro-uat-land-fund`) needs a `tempo-locality` option for a non-Total extra dimension (not in
  the kind).
- POP107D: 2015+ keeps its original query. Where a county has UATs without a value (created later), INS's county/national
  TOTAL row is published (`value.ins_total_used`); complete sums are checked against it.
- Population by age: 18 five-year groups + men + women; every query asks all 19 ages x 3 sexes (`AgeGroupsBySex`, not
  registered, size). A missing cell is 0 only when the place's groups add up to its own total for that year and sex;
  counties and country = INS's TOTAL rows, checked.
- County matrices: counties matched by name, "Regiunea X" by name at NUTS 2, macroregions not published. "Mun. Bucuresti
  -incl. SAI" = Bucharest + Ilfov (TAN0131 always, PNS101D to 1996, POP206C 1994-1995) goes to RO32 through the spec's
  `places`. A 0 only for whole-number `sum` indicators when the TOTAL matches. PNS102D is in old lei before 2005 and
  POP206C uses ICD-9 groups before 1994 (both published from the later year); TRN104F counts light accidents only from
  2005 (break flag). Matrix codes may have 4 digits (TAN0131).
