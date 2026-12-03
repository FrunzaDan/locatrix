# Agent plan for the session of 2026-12-03 (wave 3: more open Romanian sources)

Started 2026-12-03 on the owner's request ("split the work to agents"). Same isolation as
[agent-plan-2026-12-02.md](agent-plan-2026-12-02.md) §2: each agent works in its own APFS clone in the session
scratchpad, never runs git, e2e or `run.sh`, and leaves `ai_docs/status.md`, `handoff.md`, `index.md` and
`Documentation/Roadmap/*` to the main session, which merges, regenerates the data with `build --only` and runs
`./build-test.sh`.

Owner decisions (2026-12-03):
- **INS data may be used** ("it is public data, proceed with INS"). R-03 is closed on the owner's decision; INS's
  written reply is no longer awaited before building INS series.
- **Proceed** with the sources found on data.gov.ro on 2026-12-03 (exam results, local budgets, vehicles, health).
  Exam results are pseudonymised records per candidate: only totals per UAT/county are published, and a value
  from fewer than 10 candidates is withheld (reported, not shown).

Free disk at the start: 17 GB (97 % full). Floods need about 1 GB more in one clone.

## Agents

| Agent | Task | Owns (writes) | Size |
|---|---|---|---|
| **K, floods** | Build and verify the merged flood code (wave 2, agent I): download the IGSU FileGDB, `build --only ro-flood-zones` and `ro-flood-zone-share`, fix what fails, check values by hand and every tile by an independent reader | `Overlays/FloodZones/*`, `FloodZonesOverlayBuilder`, `FloodZoneShareBuilder`, `Sources/FileGdb/*`, RawStore, `Research/05` §4.3 | M |
| **L, exams** | Evaluarea Națională and Bacalaureat (Ministry of Education, CC BY 4.0) per UAT and county through the school SIIIR code; ADR-0020 (publishing aggregates of personal records) | New `Datasets/Exam*` builder(s), tests, `ADR/0020-*`, `Research/01` new § | L |
| **M, local budgets** | MDLPA local budget execution 2024 (CC BY 4.0) per UAT by name; ratios per inhabitant | New `Datasets/LocalBudget*` builder, tests, `Research/01` new § | M |
| **N, TEMPO** | INS series GOS106B (water network), GOS110A (sewer network), SAN101B (health units), SAN102C (beds) via `TempoLocalityBuilder`, plus ratios | `TempoLocalityBuilder` specs, tests, `Research/01` §2 | M |
| **O, county series** | DRPCIV registered vehicles (OGL-ROU-1.0), Ministry of Health hospital beds 2024 and CNAS outpatient doctors (CC BY 4.0), per county; ratios | New `Datasets/` builders, tests, `Research/01` new § | M |

Shared registration files (`SourceRegistry.cs`, `BusinessLogicDependencyInjection.cs`, `DerivedDatasets.cs`,
`Domain/Build/IssueCodes`, `interfaces/catalog.ts`, `Research/01-data-sources.md`, `ai_docs/api.md`): agents add
their own entries only and never reorder or rewrite others; the main session merges them three-way against the
baseline clone. `catalog.json` and `build-report.json` are regenerated, never merged.

## Progress and further owner decisions

- Merged 2026-12-03: **M** (`ro-local-budget-uat`, `ro-local-budget-per-capita`) and **O** (`ro-registered-vehicles`,
  `ro-ms-hospital-beds-county`, `ro-cnas-outpatient-doctors` and their ratios). Data regenerated in the real tree
  byte-identical to the agents'; .NET 311 passed, format clean.
- Owner decisions (2026-12-03), sent back to M and O (fresh clones M2/O2 from `baseline4`):
  - Publish county council budgets as a separate dataset; add own revenue without the income-tax shares; publish every
    column of the budget file.
  - Take **all available data**: public data is free to use; OGL-ROU-1.0 (SGG, 2014) is fine. Budgets 1999–2014
    (OGL-ROU-1.0) and DRPCIV 2012–2014 are built too. Don't ask publishers for missing data.
  - County ratios: both resident (Eurostat) and domicile (INS) population.
  - Electric-car share: higher is better (ADR-0015), reference Regulation (EU) 2023/851. Hybrid share: no direction.
- Merged 2026-12-03: **K** (floods: code ran unchanged on the real FileGDB; 1,781,061 areas, PMTiles z0–9 9.4 MiB; shares
  checked by an independent raster method within 0.03 points; flood artifacts regenerated in the real tree with
  `DOTNET_GCHeapHardLimit=0xC0000000`) and **L** (`ro-national-evaluation` EN 2021–2026, `ro-baccalaureate` Bac 2021,
  2023–2026; national values match the Ministry's figures; ADR-0020 with secondary suppression). .NET 337 passed.
- L sent back (clone L2 from `baseline5`): OGL years 2014–2017 and 2019, 2018/2020 with the nearest school network, Bac
  2022 layout, Bac session 2, county from the SIIIR prefix if it holds for every school.
- Main session (owner, 2026-12-03): 3 GiB GC heap cap in `Locatrix.Cli.csproj`; `--only` takes several ids (unknown id →
  exit 2). Flood artifacts regenerated in one capped run each (peak RSS 2.9 GB), byte-identical to K's.
- Merged 2026-12-03: **O2** (vehicles 2012–2025, cars by age, MS beds 2014–2016/2018/2024 incl. OGL packages, health units
  1970–2014, CNAS family doctors and outpatient incomes, domicile ratios, electric share direction) and **L2** (EN and Bac
  2014–2026, Bac session 2 as separate indicators, county from the SIIIR prefix: 0 mismatches in 239,786 entries).
  12 datasets regenerated in one `--only` run, byte-identical; .NET 393 passed, format clean.
- Queued for a later round: O — yearbook "-" against the yearbook's legend of signs; family doctors per 10,000.
  L — Bac session 2 of 2015 via a SCOALA → SIIIR map, only if every code maps one-to-one.
- Merged 2026-12-03: **M2** (local budgets: 10 datasets, UAT and county council, 1999–2014 OGL + 2024 CC BY, every column,
  own revenue without income-tax shares, council ratios on both populations). Regenerated in one run (27 s, 1.7 GB RSS),
  byte-identical; .NET 422 passed. **Size:** the five UAT budget datasets are 16–23 MB of JSON each (2.9 MB gzipped);
  `src/UI/public/data` is 189 MB. No dataset size warning exists yet (R-07): owner decision pending.
- Queued for M: ADR for local budgets (per-year layouts, CC BY + OGL editions, ROL→RON ×100, "new id when meaning
  changes"); 2004–2005 own revenue without tax shares if the tables identify the lines; a cited rename table for old
  UAT names; national county-council value as the sum of the 41 councils (computed, said so) for 2000–2009.
- **N** blocked (2026-12-03 02:47 EET): the TEMPO pivot answered no data query since 00:27 (one success at 00:56); metadata
  answers. Code ready in clone `N` (base `baseline3`): 4 datasets with all SAN101B (36) / SAN102C (17) categories and all
  years (per-spec `FirstYear`), query chunking (`MaxCells` 20,000; existing queries and cache keys unchanged), early-year
  zero rule (0 only after a UAT's first row before 2015), 3 ratio datasets. Not merged until built and hand-checked.
  Resume N when the pivot answers. Follow-up: extend `ro-population-uat` (POP107D) back to 1992 so ratios cover early years.
- Owner decision (2026-12-03): **option A**, split large observation files per year, and do the queued round. Main
  session: observations over 5 MiB published as `years/<yyyy>.json` + manifest (ADR-0009 amendment; 7 datasets,
  largest file now 4.4 MB, every version unchanged); flood tile polygons cut under MapLibre's vertex and ring limits
  (`FloodTiler.Drawable`). Agents **M3** (budget ADR, 2004–2005 own revenue, rename table, national council sums), **O3**
  (yearbook signs, family doctors per 10,000) and **L3** (Bac 2015 session 2) in clones from `baseline6`. The TEMPO pivot
  still answered empty at 04:23 (52 s): N and the POP107D extension stay blocked.
- Merged 2026-12-03: **O3**, **L3**, **M3** (three-way against `baseline6`, no conflicts); 15 datasets regenerated in
  one run, content hashes identical to the agents'. Flood tiles: the first fix (cutting only) showed the cuts as lines
  (the map outlines overlay polygons); replaced by coarser simplification first. `./build-test.sh` green (.NET 440,
  web 165, e2e 42 + 1 skipped). Still blocked: N and POP107D (TEMPO pivot).
- 2026-12-03 ~06:20: the TEMPO pivot answers again (POP107D, Alba Iulia 1992 = 72,432). **N** resumed in its clone,
  with the POP107D extension back to 1992. Meanwhile, main session (owner: "start loading only the years a view
  needs"): manifests carry `coverage` (indicator → level → periods); the 7 split datasets regenerated (yearly files
  and catalog unchanged); God's Eye, Explore and correlation load one year; dossiers the latest year per indicator.
- 2026-12-03 ~09:00: **N** merged (GOS106B, GOS110A, SAN101B, SAN102C, three ratios; POP107D back to 1992) and
  regenerated in one `--only` run, content hashes identical to N's. The first `./build-test.sh` failed one e2e test:
  the dossier's year-by-year search loaded all years of sparse TEMPO indicators. Fixed with the manifest's `earlier`
  list (ADR-0009); `./build-test.sh` green (.NET 455, web 176, e2e 42 + 1 skipped). Open for the owner: health-units
  size (81 MB) and `public/data` at 304 MB.
- Owner, same day: size accepted (option c). Health units stays one dataset with its zeros; no new format until R-07.
