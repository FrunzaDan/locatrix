# Countries/RO/Geography: SIRUTA, boundaries and name matching

## What it is

Romania's place model. `SirutaRegister` and `RomanianGeographyLoader` load SIRUTA (source `ins-siruta`); the county,
region and UAT boundary builders build the levels; `DevelopmentRegions`, `RomanianGeoAliases` and `UatLocalities`
(villages per UAT) support them. `RomanianCodes` declares the code schemes in published order (ADR-0063): `siruta`,
`nuts`, `lau`, `county-code`, `ocha-pcode`. `CountySeats`: the capital and the 40 county
seats by the type column (Ilfov has none); another count stops the dataset that asks.

`UatNameMatcher` (ADR-0046) places names without a SIRUTA code (`Match` reports, `Resolve` does not), in order:

1. A sector or "Judetul X" is never a UAT.
2. Exact name, type and beneficiary words dropped (CL, UAT, Primaria, Cons. Local, Municipiu; TG/RM spelled out;
   spreadsheet dates read back).
3. `Renamed`, `SourceAliases`, the country's aliases.
4. Old "i" spelling, a/i fold, article (unique in the county).
5. A SIRUTA village of exactly one UAT.
6. A bracketed former name ("fost X").
7. Ambiguous or unmatched: reported, with lei. `UatMatchTally` writes one `geo.match_tally` issue.

`SeatPlacer` places free-text addresses through it ("SAT DANCU, COM. HOLBOCA"): associations, combustion plants, CO2 sites. `PostalCounties`: the county of a
postal code by its first two digits.

Source defects: none of its own; each publisher's README lists its place problems.

## Adding to it

A new alias: one line in `SourceAliases` with its reason, never in `Renamed`.
