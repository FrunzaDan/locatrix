# ADR-0023: UAT ids built from the SIRUTA code; former ids kept as aliases

**Status:** Accepted (2026-12-03; within the owner's task "fix the three malformed UAT ids, keep old links working")

## Context
ADR-0003 gives every UAT the id `RO_<SIRUTA>`, the format of SIRUTA's `LAU` column, and the loader copied that
column. In the 2026-S1 edition (`siruta_s1_2026.csv`) it is malformed for 3 of the 3,181 UATs: 16365 Dârmănești
(Argeș) `RO__16365`, 93370 Dor Mărunt (Călărași) `RO93370`, 104635 Plătărești (Călărași) `RO104635`. Those ids went
into every published artifact (entities, boundaries, tiles, bounds, UAT datasets, the OSM pharmacy overlay) and into
links people may have shared (God's Eye `place`, Analytics `places`).

## Options
1. Keep copying the column. The ids stay malformed and change if INS fixes the column. Rejected.
2. Build the id from the SIRUTA code; old links stop working. Rejected (owner: keep existing links working).
3. Build the id from the SIRUTA code, and list the ids a place was published under before on the entity
   (`formerIds`, optional), resolved by the web app where a link names a place.
4. A separate aliases file. One more artifact to fetch and keep in sync for three entries. Rejected.

## Decision
Option 3.
- `SirutaRegister.ToEntities`: a UAT's id and `codes.lau` are `RO_` + its SIRUTA code. A `LAU` column that differs is
  a source defect, reported every build as an info `geo.lau_code` in the geography step (owner, 2026-12-03: info, not
  a warning; the fix is ours, nothing for a reader to act on).
- `formerIds` (optional, omitted when empty) on `GeoEntity`: the ids published before. They are a fact of Locatrix's
  own history, not of the source, so they live in code (`SirutaRegister.FormerUatIds`, SIRUTA code → former ids) and
  survive a future SIRUTA edition that fixes the column. A former id whose UAT leaves the register is reported
  (`geo.former_id`).
- `RomanianGeographyLoader` checks every id before publishing: each UAT id is `RO_<its own SIRUTA code>`, no former id
  is a current id or belongs to two places. Any break is an error `geo.id_malformed` and the geography step fails
  (the build stops; the previous geography stays published).
- The web app: `GeographyStore.currentId(id)` maps a former id to the current one. God's Eye (`place`) and Analytics
  (`places`) resolve link ids through it; the page opens the place and rewrites the URL to the current id. Data
  files never use former ids; the pipeline's matcher does not accept them.

## Consequences
+ Every UAT id follows ADR-0003; links shared before 2026-12-03 keep opening their place.
+ No `schemaVersion` bump: `formerIds` is optional and older readers ignore it.
− Every artifact holding one of the three UATs changed on regeneration (new ids, new versions).
− An id change in the future (a merge or split, M2's `GeoChange`) must add the old id to `formerIds` the same way.
