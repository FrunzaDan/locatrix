# Countries/RO/Geography: SIRUTA, boundaries and name matching

## What it is

Romania's place model. `SirutaRegister` and `RomanianGeographyLoader` load the SIRUTA register (INS via data.gov.ro, source
`ins-siruta`); `CountyBoundaryBuilder`, `RegionBoundaryBuilder` and `UatBoundaryBuilder` build the boundaries;
`DevelopmentRegions` and `RomanianGeoAliases` hold the regions and aliases; `UatLocalities` lists the villages of each
UAT; `UatNameMatcher` matches names to UATs for sources that carry no SIRUTA code (ADR-0046).
`RomanianCodes` declares Romania's code schemes in published order (ADR-0063): `siruta` (the local scheme), then the
shared `nuts`, `lau`, `county-code`, `ocha-pcode`; build a place's codes with `RomanianCodes.Of(...)`.

## Name matching (`UatNameMatcher`)

`Match(geography, county, label, issues, localities, tally?, money?)` (and `Resolve` without reporting), in this order:

1. A sector or "Judetul X" is never a UAT.
2. Exact name, with type and beneficiary forms dropped (CL, UAT, Primaria, Cons. Local, Municipiu; TG/RM spelled out;
   spreadsheet dates read back).
3. `Renamed` + `SourceAliases` + the country's aliases.
4. Old "i" spelling, a/i fold, article (unique in the county).
5. A SIRUTA village of exactly one UAT (`UatLocalities.LoadAsync`).
6. A bracketed former name ("fost X").
7. Ambiguous or unmatched: reported, with lei.

`UatMatchTally` writes one `geo.match_tally` issue. New aliases go in `SourceAliases`, never `Renamed` (the four-argument
overload keeps its results).

## Known source defects

None of its own; each publisher's README lists what its file gets wrong about places.

## Adding to it

A new alias: one line in `SourceAliases` with its reason. Another country's matcher lives in its own `Countries/<CC>/`.
