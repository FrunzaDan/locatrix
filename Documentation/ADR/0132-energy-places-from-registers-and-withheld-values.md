# ADR 0132: Energy: places from a second register, values withheld, and emissions with a better side

- Status: accepted (2026-12-26; the owner asked for the energy group of Research 16, the rules below are the agent's)
- Extends: ADR-0046 (matching places), ADR-0095 (colours), ADR-0100 (themes), ADR-0130 (`census-table`)

## Context

The energy sources say little about where things are. ANPM's verified CO2 has no place at all; its inventory of large combustion plants has it only inside
an address; MDLPA's gas projects are partly shared by several municipalities. Two of the files have visible errors. ANRE, the energy regulator, answers 403 to every
automated request, `robots.txt` included.

## Decision

- **CO2 sites get their place from the European Commission's Union Registry**, joined by the installation's number (295 of 295 sites). A match by name to the
  Romanian list of industrial sites, as planned, would have placed about 99 of 131 and needed a guess each time.
- The registry's town is read in the county of its postal code (`PostalCounties`). All 295 were read by hand: 26 whose town is an office, a county, a misspelling or
  in another county are in `EtsEmissionsBuilder.Corrections`, each with its reason, and the build report lists them.
- After a place's last site stops reporting, its value is 0; before the first, there is none.
- **A value no fuel can give is withheld, not repaired** (Colterm unit 6, 2025: 159,926 t of NOx, probably 159.926). The place, its county and the country get no
  value for that pollutant and year, because a sum without it would be too low.
- **ANPM's files of 2014-2022 are not used**: they repeat the same emissions in every year.
- **Emissions have a better side**: CO2, SO2, NOx and dust are "lower is better", since EU law makes them fall (Directives 2003/87/EC, 2010/75/EU, 2016/2284). Fuel, capacity
  and the number of units have none.
- A gas project several municipalities share counts for its county and the country, on no place.
- `census-table`, layout `regions`, also reads tables whose first block is the national total and the second the urban places. The kinds of heating are several answers per
  home, so they are published one by one and never added.
- `SeatPlacer` (free-text addresses) moved from the associations' module to `Countries/RO/Geography`: three sources use it.
- A fifth theme, "Energy and heating", holds only questions every county has a value for; district heating (31 counties) and CO2 (40) are not in it.
- **Prosumers are not built.** ANRE's block is respected; the pipeline does not pretend to be a browser. The same numbers are in no open source found.

## Consequences

- A town with a power plant is "worse" on the CO2 map although it makes electricity for others; the description says so.
- Next year's CO2 file is a new package and may bring new sites: a site without a readable place is reported and counts in the country only.
- The Anghel Saligny list of all projects has no gas project. Its description said it did; it now points to the gas dataset (12.9 billion lei apart).
