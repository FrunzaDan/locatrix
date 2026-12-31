# Ins/Tempo: TEMPO matrices and the population series

## What it is

INS's TEMPO online statistics. `TempoClient` fetches matrices. Spec kinds
`tempo-locality`, `tempo-county` and `tempo-national` build datasets from spec files; two builders make the population series. Sources:
`ins-tempo`, `ins-siruta` (see [Ins](../README.md)).

## Builds

`ro-population-uat` (POP107D, from 1992), `ro-population-age-uat`, and every `tempo-locality`, `tempo-county` and
`tempo-national` spec; ratios such as `ro-population-age-structure`.
Every indicator names its matrix as `table` (ADR-0084) with the classic interface's page for it.

## Known source defects

- A share (`aggregation` none) in `tempo-locality` is not compared with the county total and gets no 0 (SOM101F).
- Crop areas (AGR108A) differ from INS's totals by 1-5 ha (sample surveys), so zeros are not written in those years.
- TUR103D and TUR105E disagree for Grivița (SIRUTA 164133): more nights than bed-days, left out of the occupancy ratio.
- The pivot omits zeros: 0 only for listed localities when the county total matches. A dimension without "Total" is
  summed only if named in `SumOver`. A comma in a label comes as a space (SAN102C). An indicator with no national
  value is reported (`source.no_values`).
- A part of a total (option "Total" read beside it) that was at least 100 and a quarter of the total, and loses its row while the total keeps at
  least half its level, gets no 0 (`value.zero_not_believed`): GOS118A has no household gas for the town of Tulcea from 2022. The county's
  figure lacks it too and is `withheld`. Not where a part can really end (`partsCanEnd`: accommodation types, public dwellings).
- Rows that look swapped or impossible are `withheld`, never swapped back: TAN0131 Brașov/Brăila 2024, Caraș-Severin/Călărași 2021–2022 with
  their regions; TFT0522 Nord-Vest 2025. `check.between` finds a region outside its counties' values in every dataset.
- FOM104D by locality: INS moves whole counties by one percentage in some years and changes the split in others (`employees_split_*`).
  POP206C 2025: deaths moved between causes (Iași; `other_causes_high_2025`). JUS104C 2024: Ilfov under Bucharest. POP210D: Bucharest 2017–2018.
- AGR110A writes a yield of 0 where nothing was sown (from 2023): `perUnitOf` leaves it out.
- The pivot can hang for hours or answer an empty 200. Matrix shape is checked; county sums are
  published only when complete. Queries over 20,000 cells are split by category, then year.
- `firstYear` defaults to 2015. Before 2015 a 0 is set only from the
  UAT's first row.
- Towns-only matrices (GOS102A-105A, "Municipii si orase"): per-inhabitant ratios exclude counties and the country.
- SCL101C `ro-education-units-uat` (primary and lower secondary combined before 2013);
  ART112A `ro-spectators-uat` (about 105 localities; sparse levels warn on coverage).
- Series breaks INS states in words get a flag via the spec's `seriesBreaks` (ADR-0031): LOC101B/LOC103B
  `census_rebased` on 1991, 2001, 2011, 2021 (ratios carry it); POP304B/305B `reference_date_changed` on 2001. No
  per-locality migration balance (county only, POP303B). SCL103D from 1992 (Y = school year Y/Y+1).
- A break of one indicator stands with it (`indicators[].seriesBreaks`): SAN101B hospitals and health centres 2022,
  laboratories 2006, spa sanatoriums 2007 (SAN102C beds too); SAN102C dialysis day beds 2022; JUS107A/JUS107B rates 2012.
  `hospital_beds` has none: it includes health centres with beds in every year. Health centres have no value in 2022 and
  2023, so 2024 carries their flag (`value.series_break_moved`).
- Justice (`Specs/safety/`): "Mun. Bucuresti -incl. SAI" (JUS109A/JUS107B to 2002, JUS104C/JUS107A to 2001) maps to
  RO32. Rates use population by domicile 2003-2011, resident from 2012 (flagged); INS does not say which before 2003. TFT0522 starts 1 Feb 2014 (2014 = 11 months).
- Deaths in Vâlcea (POP206D, POP206C, Eurostat `demo_r_gind3`): below the county's 1994–2010 share of the country in every
  year of 2011–2024, back in it in 2025; no source says why. Flagged `few_deaths_valcea` (`placeFlags`, ADR-0130).
- Net earnings: FOM106E (CAEN Rev.2) ends in 2023, FOM106H (Rev.3) goes on (`continuedBy`). Totals only: the sections break.
- Foreign trade (EXP101J/EXP102J): monthly only; the unfinished year is left out. "Nespecificat" has no county (`unplaced`).
- Research: CDP104B has several units (`unitOption`: lei after 2005). County rows differ from their sum by 1–2 thousand lei in
  2023–2024; Ialomița has no staff row in 1995–2002 (no value, not 0).
- Private land ownership (2010+, `ro-uat-land-fund`) needs a non-Total extra dimension the kind lacks.
- POP107D: where a county has UATs without a value (created later), INS's TOTAL row is published
  (`value.ins_total_used`); complete sums are checked against it.
- Population by age: a missing cell is 0 only when
  the groups add up to the place's total; counties and country = INS's TOTAL rows, checked.
- County matrices: counties and "Regiunea X" matched by name; macroregions not published. "Mun. Bucuresti -incl. SAI"
  = Bucharest + Ilfov (TAN0131 always, PNS101D to 1996, POP206C 1994-1995) goes to RO32 via `places`. A 0 only for
  whole-number `sum` indicators when the TOTAL matches. PNS102D is in old lei before 2005 and POP206C uses ICD-9
  before 1994 (both published from the later year); TRN104F counts light accidents only from 2005 (break flag).
  Codes may have 4 digits (TAN0131).
- Roads and railways (`Specs/transport/`): TRN139A has two category dimensions, read as two sets of `fixed`; its surfaces of
  county and communal roads in 2003 do not add up to the total, so surfaces are read at "Total" roads only. Gravel and
  earth from 2000, county and communal roads apart from 2007, motorways from 1995. TRN143A: counties jump in 2022 (RINF
  register, flagged `source_changed`) and in 2005 (no reason given, reported by `check.step`).
- Passengers and airports (`tempo-national`): TRN135A/TRN136A count private operators from 1994, road by a new method from
  2008, all vessels from 2024 (each flagged on its own indicators); from 2021 a 0 is under 500 passengers. TRN133A has
  several units: each indicator names its own. TRN137A/TRN138A goods follow EU rules from 1998 (road), 2002 (air) and 2004
  (rail, sea, inland waterways): `eu_rules_applied`. Road tonnes fall 40 % in 2010, no reason given.

- Minimum income (ASS118F, `ro-minimum-income-ins-county`): from 2024 the inclusion aid replaces the benefit (flagged
  `benefit_changed`). Brăila 2025 looks swapped with the family benefit (ASS118D), by the average payment; it and the sums
  made with it (RO22, RO) are left out (`withheld`). Caraș-Severin 2025 looks doubtful (families doubled, average halved) and
  is kept with a note.
- Water and sewer connections (PMI109A/B): more people than residents in some counties; the share
  (`ro-water-sewer-people-share`) leaves out values above 100 % (`maxValue`).

## Adding to it

A matrix: a `tempo-locality` or `tempo-county` spec, or `tempo-national` when it has no place dimension; no code. A county matrix with a second category (SCL109B) uses
`fixed` in one file per dimension (`ro-graduates-county`, `ro-graduates-form-county`).
The levels × forms cross (`ro-graduates-level-form-county`) names the level in `option` and the form in the indicator's own
`fixed` (it replaces the file's `fixed` for that dimension); one query per matrix and set of fixed options.
A value the source gets visibly wrong is left out with `withheld` (places, year, note); it is reported as `source.value_withheld`.
