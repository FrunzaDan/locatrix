# Pipeline sources (2): TEMPO, area, budgets, population

## What it is

Source defects and rules for INS TEMPO matrices, UAT area and land fund, MDLPA local budgets and the population series. Part 1: [pipeline-sources](pipeline-sources.md).

## Gotchas

- TEMPO "category, county, locality" matrices: `TempoLocalityBuilder` (a `tempo-locality` spec file per dataset; INS's TOTAL rows for
  county/country). The pivot omits zeros: 0 only for listed localities, and only when the county total matches.
  `Option: null` = no category dimension (POP201D); a dimension without "Total" is added up only if named in `SumOver`.
  `firstYear` per spec (default 2015; most specs since wave 9 take the matrix's first year, 1990–2000); before 2015 a 0
  only from the UAT's first row (UATs created later have no earlier rows). Wave 18: ART101B `ro-libraries-uat`, SCL101C
  `ro-education-units-uat` (localities carry only the combined primary + lower secondary level before 2013), ART112A
  `ro-spectators-uat` (~105 localities; sparse levels fail coverage checks as warnings). Towns-only matrices (GOS102A–105A) name the
  locality dimension "Municipii si orase"; their per-inhabitant ratios exclude counties and the country. Queries over `MaxCells` (20,000) are split by category, then year.
  The pivot writes a comma in a label as a space (SAN102C): categories are matched by `NameNormalizer.Key`; an indicator
  with no national value is reported (`source.no_values`). The pivot can hang for hours or answer an empty 200 (2026-12-03; again 2026-12-04/05,
  when it kept K's four wave-15 matrices from building; it answered again 2026-12-05 06:06Z and they were built: Cluj
  2024 JUS109A 9,408, JUS104C 1,550; Cluj-Napoca SOM101E 2024 624).
- Justice (wave 15, `Specs/safety/`, sensitivity `justice`): JUS109A/JUS107B "Mun. Bucuresti -incl. SAI" until 2002 and
  JUS104C/JUS107A until 2001 are mapped to RO32; JUS rates use the population by domicile 2003–2011 and the resident
  population from 2012 (stated in the notes, not flagged); TFT0522 starts on 1 Feb 2014 (2014 = 11 months).
- TEMPO has no status codes: a break INS states in words (or its census rebases show) gets Locatrix's flag via the spec's
  `seriesBreaks` list (one code, one label; ADR-0031 amendment). LOC101B/LOC103B from 1990: `census_rebased` on 1991,
  2001, 2011, 2021 (the year ends nearest the 1992/2002/2011/2021 censuses; ratios carry it); POP304B/305B:
  `reference_date_changed` on 2001. TEMPO has no per-locality migration balance (only county, POP303B). SCL103D from 1992 (label Y = school year Y/Y+1).
- `ro-uat-area` (`UatAreaBuilder`): ANCPI polygons → `Laea3035` → km², sums per county/country; checked against INS AGR101B
  (+0.001 %). `ro-population-density` divides POP107D from 2011 by it.
- `ro-uat-land-fund` (spec, AGR101B): INS's official area and land use, ha, 1990–2014 (frozen); next to `ro-uat-area`, not
  replacing it. Private ownership (2010+) needs a `tempo-locality` option for a non-Total extra dimension (not in the kind).
- MDLPA local budgets (`LocalBudgetSource` reads 1999–2014 (OGL archive) + 2024 (CC BY) once; 10 `LocalBudgetBuilder`
  specs: UAT and county council × headline / revenue / titles / chapters / 1999–2005). One `BudgetLayout` per year range
  (`LocalBudgetLayouts`): columns found by the number or code row and checked by heading words (code only as a reported
  fallback); a line whose meaning changed gets a new id (ADR-0021). 1999–2004 "milioane lei" ×100 (ROL→RON, Law 348/2004).
  Bucharest = sheet total; county = B+C+D; council = row A; national council value = Σ 41 councils per line (all needed;
  `derivedLevels: [country]`), checked against "total CJ". Ratios (2026-12-04): education per pupil (÷ kindergarten +
  pre-university pupils of school year Y−1/Y), health, transfers (VAT 11.02 + subsidies) per inhabitant, capital/EU/PNRR
  shares, county-council versions; "local-budget spending only" (what they pay for, e.g. salaries, is not verified). Rows matched by SIRUTA, else name, else a cited rename
  (`LocalBudgetRenames`, one law per row), else a unique loose match (old spellings, prefixes, abbreviations), all reported.
- POP107D (`ro-population-uat`) from 1992; 2015+ keeps its original query. Where a county has UATs without a value (created
  later), INS's county/national TOTAL row is published (`value.ins_total_used`); complete sums are checked against it.
- POP107D by age (`TempoUatPopulationAgeBuilder`, `ro-population-age-uat`): 18 five-year groups + men + women; every
  query asks all 19 ages × 3 sexes (groups by sex come from the same cache: `AgeGroupsBySex`, not registered, size).
  A missing cell is 0 only when the place's groups add up to its own total for that year and sex; counties/country =
  INS's TOTAL rows, checked. Ratios: `ro-population-age-structure` (shares, old-age dependency, women per 100 men).
- TEMPO county matrices (`TempoCountyBuilder`, `tempo-county`): counties matched by name, "Regiunea X" by name at NUTS 2,
  macroregions not published. "Mun. Bucuresti -incl. SAI" = Bucharest + Ilfov (TAN0131 always, PNS101D to 1996,
  POP206C 1994–1995) → RO32 through the spec's `places`. A 0 only for whole-number `sum` indicators when the TOTAL
  matches. PNS102D is in old lei before 2005 and POP206C uses ICD-9 groups before 1994 (both published from the later
  year); TRN104F counts light accidents only from 2005 (break flag). Matrix codes may have 4 digits (TAN0131).
