# Agent plan, 2026-12-04 (wave 9: more data on spec files, roadmap workstream C)

Started 2026-12-04 when the owner said "proceed" after wave 8. The rules come from the owner's standing decisions:
- take every year and column of public data;
- record each source's licence in `Research/01-data-sources.md` before using it;
- never ask publishers;
- the 2026-12-04 queue: dwelling stock back to 1990 and AGR101B official area.

C6 and C7 (NetCDF climate, CORINE, ONRC, turnout) need an ADR or an owner decision first, so they are not in this wave.

## Agents

Isolation is the same as in wave 8:
- one APFS clone per agent, plus a base clone, all under `wave9/` in the session scratchpad;
- one pipeline at a time, through `run-pipeline-locked.sh`;
- no agent runs the full pipeline.

New data changes the catalog and the build report, so acceptance is per agent:
- run `build --only <your ids>` in your clone;
- every file of a dataset you did not mean to change stays byte-identical to `wave9/base`;
- every value you publish has been recomputed by hand or by an independent script for 2–3 places and a total, and
  the comparison goes in your report.

| Agent | Roadmap | Task | Owns | ADR |
|---|---|---|---|---|
| **T**, TEMPO localities | C1 + queue | New `tempo-locality` spec files for the UAT matrices:<br>• drinking water supplied (GOS108A), gas (GOS116A), heat (GOS109A), streets (GOS104A/105A), green space (GOS103A);<br>• internal migration by locality;<br>• any other "județe și localități" matrix that is worth it.<br>Every count also gets its per-capita ratio spec. `ro-dwelling-stock` goes back to 1990, with the 2011 census break flagged like 2021's. Kind changes go into the spec loader and schema if needed | `Countries/RO/Specs/{infrastructure,housing,demographics}/*` (new and dwelling), `Datasets/TempoLocalityBuilder.cs`, `Specs/*`, `Sources/InsTempo/*`, their tests | amendment to 0031 if the kind changes |
| **A**, age, sex, area, census | C1 + C2 + queue | • POP107D by age group and sex per UAT, 1992–today: every group and sex (split per year), plus share and dependency ratios;<br>• INS AGR101B land fund per UAT (frozen 2014) as its own "official area" dataset, next to `ro-uat-area`;<br>• census 2021 tables 5.29 (active population) and 1.06 (birthplace) per UAT.<br>Report sizes; if the new files add more than 150 MB, stop and report the options | `Datasets/TempoUatPopulationBuilder.cs`, `Datasets/Census*`, a new census-table builder, `Countries/RO/Specs/demographics/*` (new ids only), their tests | — |
| **E**, Eurostat and NUTS 2 | C2 + C3 | • New level: the 8 development regions (NUTS 2), with boundaries preferably dissolved from the published county polygons (no new source), entities, catalog level and plurals;<br>• Eurostat NUTS 3 tables (GVA by sector, employment, population change, structure) and NUTS 2-only tables (life expectancy, attainment, poverty risk, R&D), each code checked live;<br>• the UI has to show the new level wherever it is level-agnostic | `Countries/RO/*.cs` (levels, boundaries), `Geography/*`, `Sources/Eurostat/*`, `Datasets/EurostatRegionalBuilder.cs`, `Countries/RO/Specs/**/eurostat specs`, UI level fixes only, their tests | **ADR-0035** (NUTS 2 level) |
| **O**, OSM layers and distance | C4 | • OSM counts per UAT (hospitals, clinics, schools, supermarkets, fuel, EV charging) as a generic `osm-count` spec kind (pharmacies move to it, byte-identical), each with a per-capita ratio;<br>• point overlays where useful;<br>• population-weighted straight-line distance to the nearest hospital and pharmacy per UAT, from the 1 km grid cells; called straight-line, not travel time; ODbL | `Sources/Osm/*`, `Overlays/Osm*`, `Datasets/OsmPharmacyCountBuilder.cs`, new `osm-count` kind code (agreed with T's `Specs/*` edits by the main session), a new derived builder, `Countries/RO/Specs/health/*` OSM files, their tests | **ADR-0036** (OSM counts and distance) |
| **H**, health lists | C5 | • ANMCS hospital accreditation (county, category);<br>• CNAS contracted providers;<br>• INSP beds.<br>Each source's licence is checked and recorded first; skip and report any that is not open | `Datasets/CountySeries.cs`, new `Datasets/Health*` builders, their specs and sources, their tests | — |

Overlaps the main session will merge by hand:
- `Sources/SourceRegistry.cs` (or the pack's sources), DI, `Localisation/ro`;
- `Research/01-data-sources.md`, `ai_docs/api.md`, the ADR README;
- `Specs/*` (T and O).

## Rules for every agent

- Work only in your own clone under `wave9/`, using absolute paths. No git, no e2e, no `run.sh`.
- Leave `status.md`, `handoff.md`, `index.md` and the roadmap alone. Update your concept-note lines, kept short.
- Run every pipeline through
  `/private/tmp/claude-501/s/045833090323/scratchpad/run-pipeline-locked.sh <CLONE> build --only <ids>`.
  Never the flood ids.
- C#: nullable, warnings are errors, analyzers on, records. Run `dotnet format --verify-no-changes`. No new NuGet
  package without a licence check; stop and report before adding one.
- Every value comes from the cited source. Source problems go in the build report as issues, never silently. Romanian
  texts are written for every new text (spec inline `{"en","ro"}`, or `Localisation/ro` for C# builders); a
  missing translation fails the build.
- Report:
  - the files changed;
  - the ids added, with indicator and row counts and sizes;
  - the licence of each source;
  - the independent value check;
  - checks with counts, and anything open.

The main session, after the merge:
1. Resolve the overlaps.
2. Run one full pipeline build: no failed step, and the unchanged datasets keep their versions.
3. Run the full `./build-test.sh`.
4. Update the docs.

## Progress

- 2026-12-04: plan written. Clones `base`, `T`, `A`, `E`, `O`, `H` taken together from the tree that was green after
  wave 8.
- Five agents started (T, A, E, O, H).
- O merged (no conflicts): `osm-count` spec kind (pharmacies moved, byte-identical), `ro-osm-health-facilities`,
  `-schools`, `-supermarkets`, `-fuel-charging` and their `-per-10k` ratios, `ro-osm-health-distance` (straight-line,
  population-weighted from the 1 km grid; national hospital 6.4 km, pharmacy 4.6 km), overlays `osm-hospitals`,
  `osm-schools`, `osm-fuel-charging`; opt-in `mergeNested` (nested hospital/school elements counted once); ADR-0036.
  Independent check 26/27 counts exact (the one miss is a multipolygon the check script skips); distance within 0.007 km.
- E merged (ADR README and the spec-count test resolved by hand): level `nuts2` (8 development regions, polygons
  dissolved from the county coverage; 3 HDX county outlines self-intersect, repaired and reported), 16 Eurostat datasets
  (371 indicators, ~8.3 MB), spec fields `filters` and `allowNegative`, UI drill-down keeps the two finest levels;
  ADR-0035. Agent: .NET 616, web 424, i18n 790/790; existing datasets byte-identical.
- H merged (spec-count test resolved): `ro-anmcs-hospital-accreditation`, `ro-cnas-contracted-providers`, their ratios;
  ANMCS county-level only (addresses free text); 21 undated CNAS lists skipped; 0 differences on 243 recounted values.
  Sent back to add INSP 2020–2022 to `ro-ms-hospital-beds-county` (take all public data).
- The spec-count test now counts the spec files on disk per kind, so later specs need no test edit.
- Real tree after O + E + H: build clean, format clean, .NET 669/670 (the ratio-inputs test waits for the full
  rebuild).
- T merged (spec-count test resolved; `Specs/*` merged cleanly with O and E): 11 new `tempo-locality` datasets
  (drinking water, gas, heat, streets, green space, domicile and residence migration, marriages/divorces, infant deaths,
  employees, living floor area) and 11 ratios; `ro-dwelling-stock` from 1990 with public/private and census breaks at
  1991, 2001, 2011, 2021 (data show all four); `seriesBreak` → `seriesBreaks` (ADR-0031 amendment); towns-only
  matrices. No migration balance per locality (TEMPO has none); water capacity per inhabitant left out (counted where
  the plant stands). **Size: +186 MB** to `public/data` (owner rule "take all public data"; O7 moves data out of
  git). Independent check: every value matched (5 places, 13 indicators). Real tree: .NET 670/673 (3 read the
  published catalog; wait for the rebuild).
- A merged (Research/01 and two count tests resolved by hand): `ro-population-age-uat` (POP107D, 18 groups + men and
  women, 1992–2026, 77.5 MB in yearly files), ratio `ro-population-age-structure` (shares, old-age dependency, women per
  100 men), `ro-uat-land-fund` (AGR101B, 13 uses, 1990–2014), census 2021 tables 5.29 and 1.06 with their ratios.
  **+129 MB.** Not published: the 36 groups by sex (~150 MB more; owner decision) and single years. 869 values checked,
  0 mismatches; groups and men + women equal `ro-population-uat` for all 109,820 geo-years. The "2 % median" area note
  was wrong: measured median 0.46 % (status.md corrected). Table 1.06 drops the "I" after "Ț" in 65 names (matched
  only when unique, reported). Real tree after O, E, H, T, A: build and format clean; .NET 686/689 (3 wait for the
  rebuild). Waiting for H's INSP follow-up, then the full rebuild.
- H's follow-up merged (SourceRegistry, Research/01 resolved by hand): INSP `unitati-cu-paturi` (CC BY 4.0) adds
  2020–2022 to `ro-ms-hospital-beds-county` (source `insp-hospitals`; same table and coverage, no break; no overlap
  with the ministry's years); check 2021 Alba 9/2,049, Caraș-Severin 5/1,743, national 330/116,598.
- Agents' raw downloads copied into the real `data/raw` (rsync, existing files kept), then the full pipeline build
  started. Real tree: build and format clean, .NET 687/690 (3 wait for the rebuild).
- Full pipeline build: exit 0, 18 min, peak 3.1 GB, 140 steps (84 published, 56 partial, none failed); 124
  datasets, 998 indicators, 11 overlays, 29 sources, 665 MB; only the 4 datasets meant to change got new versions.
- 141 new better/worse directions (E, H, A) were not recorded: reviewed and listed with their references in an
  ADR-0015 amendment (owner review pending).
- First `./build-test.sh`: .NET 690, web 424, i18n 790/790; e2e 2 failed (agents do not run e2e):
  - Explore's level toggle with three levels overflowed the filter card (the "Municipality" button was cut off). The
    filter row now wraps (flex instead of a fixed grid). The copy-link test now picks the last level toggle.
  - The datasets search test modelled only titles and indicator names. It now uses the page's fields (description,
    category and tags too); a new dataset mentions "unemployment" in its description.
- Second `./build-test.sh`: green (.NET 690, web 424, i18n 790/790, e2e 80 + 1 skipped). Wave 9 done.
