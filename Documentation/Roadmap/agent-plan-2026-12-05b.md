# Agent plan, 2026-12-05 (wave 17: transit, building age, older elections, checks)

From the roadmap's "Open work" and wave 16's open items (`history.md`). Protocol: `ai_docs/agent-waves.md`. Status:
**prepared, waiting for the owner's go** (2026-12-05; the owner decides when, and may change it first). When it runs,
the questions below are taken at the recommendation, each **assumed**; the owner may overturn any.

## What we have today (after wave 16)

- Catalog: 192 datasets, 1,427 indicators, 17 overlays, 53 sources; one live layer (USGS); `timetables/RO.json`;
  `representation/RO.json` (deputies 2008–2024, Senate 2024).
- Data on disk 1.7 GB (place files 771 MB). Gate 2026-12-05: .NET 1364, web 127 files (1001 tests), i18n 1421,
  e2e 199 passed + 2 skipped; bundle initial 643.00 kB (warning 680 kB).
- Clones copy `public/data` as it is on disk (`cp -cR`), whether or not it is in git (ADR-0039).

## Owner questions (recommendation first; all **assumed**)

1. City transport: **static GTFS feeds with no stated licence (TPBI Bucharest–Ilfov, Cluj, Iași and the other
   external.gtfs.ro feeds with a current calendar) are used under O16, the gap recorded**; a UAT without a feed has no
   value, never 0 (ADR-0054).
2. Building age: **census 2021 table 7.8 at county level only** (INS does not publish it per UAT).
3. Senate before 2024: **read senat.ro's older legislatures with a form post** (no new dependency); party now only where
   the site gives no party at election.
4. Local elections 2008 and 2016: **turnout and the mayor's party (party only)**, as 2012/2020/2024.
5. Declared checks: **warnings by default** (ADR-0055); a check that fails today is reported, never loosened.
6. Scheduled trains: **the clock in the URL (`trains=`, `tdate=`, `ttime=`)**; departures **load on a button** in the
   dossier (no 276 KB download for a place without a station); departures after midnight come from the next day.
7. Nearby: **overlay points within 10 km (5 / 10 / 25) of the selected place's box, straight-line, labelled so**, worked
   out in the browser from loaded overlays only.
8. Voters by age and sex: **counts and shares both kept** (wave 16 A's question).

## ADRs (before phase 0)

- ADR-0054 Static GTFS as a source kind (written 2026-12-05, Proposed).
- ADR-0055 Declared checks in spec files (written 2026-12-05, Proposed).

## Agents (ports from 4491; briefs in the session scratchpad `briefs17/`)

| Agent | Model | Work | Owns | Port |
|---|---|---|---|---|
| G | Opus | ADR-0054: `gtfs-static` spec kind, feeds list, stops/routes/weekday departures per UAT and county, ratio per 1,000 residents | `Sources/Gtfs*`, `Datasets/Gtfs*`, `Specs` kind `gtfs-static` + its spec files, `Localisation/ro/transit.json` | 4491 |
| B | Sonnet | Census 2021 table 7.8: residential buildings by period of construction per county, shares before 1990 and after 2010 | `Datasets/CensusBuildingAge*`, its specs, `Localisation/ro/building-age.json` | – |
| S | Opus | Senate before 2024: `IRawStore.PostFormAsync`, older legislatures from senat.ro | `DataAccess/RawStore*`, `Abstractions/IRawStore.cs`, `Representation/Senate*` | 4493 |
| E | Opus | AEP locals 2008 and 2016: turnout and mayor's party | `Datasets/Aep*` | – |
| K | Opus | ADR-0055: `checks` block in specs, `SpecChecks` runner, checks on the TEMPO, Eurostat and ratio specs | `Specs/DatasetSpec*`, `dataset-spec.schema.json`, `Specs/SpecChecks*`, `checks` blocks in existing spec files | – |
| C | Sonnet | Trains: clock in the URL, departures on a button, after midnight from the next day, report lines not repeated | `utils/timetable-*`, `services/timetable-clock*`, `components/gods-eye-timetable/*`, `components/timetable-*`, `Timetables/TimetablesStep.cs` (report) | 4496 |
| Q | Opus | Nearby: overlay points within a radius of the selected place in the God's Eye dossier and on the place page | `utils/nearby*`, `components/nearby-points/*`, area `nearby` | 4497 |
| R | Sonnet | Research 11: which Research 07 sources are built, which are left, the next six with licences checked | `Documentation/Research/11-*.md` | – |

Phase 0 (main session): anchors `// wave 17 <agent>` in `SourceRegistry.All` (G, B, S, E) and the DI file (G, B, E,
K); `### <agent> (wave 17)` in `01-data-sources.md` (G, B, S, E); translation area `nearby` (Q); ports in
`agent-waves.md`.

Merge order: K first (spec schema), then G, B, E, S (data), C, Q (web); R any time.

## What each brief says (common part: `tools/agents/brief-common.md`)

- **G** (read ADR-0054, Research `10-bucharest-gtfs.md`, `10-city-gtfs.md`, the rail placing `Overlays/UatPlacing.cs`):
  a GTFS zip reader (`stops`, `routes`, `trips`, `stop_times`, `calendar`, `calendar_dates`; streaming, no new package);
  spec kind `gtfs-static` listing feeds (TPBI `gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip`, external.gtfs.ro Cluj and
  Iași, others from `external.gtfs.ro/metadata/feeds.json` whose calendar covers today); one `SourceInfo` per feed,
  "licence not stated" quoted from each site; per UAT and county: stops, routes, departures on an average weekday;
  stops outside every UAT reported; a ratio spec per 1,000 residents. Acceptance: three UATs hand-checked against the
  raw files (e.g. Cluj-Napoca stops, a Bucharest–Ilfov commune, Iași); no feed → no value; tests on a small real sample.
- **B** (read Research `10-census-building-age.md`, the census builders): table 7.8
  `RPL2021_Tabel-7.N.xlsx` (7.8) per county: residential buildings by the ten periods and "not available", by type;
  shares built before 1991 and after 2010 as a ratio. Acceptance: county rows sum to the national row; three counties
  hand-checked against the xlsx.
- **S** (read `Representation/Senate*`, `DataAccess/RawStore.cs`): `PostFormAsync(sourceId, url, fields, ct)` cached
  like GET (key from URL + fields); read `FisaSenatori.aspx`'s view state and post it per legislature (2020, 2016,
  2012, 2008 where offered); one request a second. Never the birth date on the cards. Acceptance: senators per
  legislature; Cluj 2020 hand-checked; the artifact scan test still passes; `representation.spec.ts` with axe.
- **E** (read `Datasets/Aep*`, `pipeline-sources-civic.md`): AEP locals 2008 and 2016 (data.gov.ro first, then
  prezenta.roaep.ro), turnout and mayor's party per UAT through `UatNameMatcher.Resolve`; party names as AEP writes
  them, person-named parties by abbreviation; candidate names never read into the output. Acceptance: national totals
  against AEP's own figures, quoted; earlier years unchanged; three UATs hand-checked.
- **K** (read ADR-0031, ADR-0055, `Specs/*`, `RejectRepeatedCountyRates`): the `checks` block in
  `dataset-spec.schema.json` and the spec loader; `SpecChecks` runner after spec builders; issue codes
  `check.sums`, `check.range`, `check.coverage`, `check.repeated-period`; declare checks on every `tempo-locality`,
  `tempo-county`, `eurostat-regional` and `ratio` spec where the source has the rows to check. Acceptance: the first
  run's failures listed in the report with counts; no dataset changes status; loader and runner tests.
- **C** (read ADR-0051 Implementation, `ai_docs/gods-eye.md` "Scheduled trains"): URL `trains=`, `tdate=`, `ttime=`
  (not written by scenes; reload restores); departures behind a "Show departures" button; after the last train of the
  day, the next day's first ones labelled with their date; the `timetables` step stops repeating the reader's `rail.*`
  issues. Acceptance: unit tests, `timetable.spec.ts` extended, axe.
- **Q** (read `ai_docs/gods-eye.md`, the dossier, the place page, overlays in `web-map.md`): points of the active
  overlays within 5 / 10 / 25 km of the selected place's box, nearest first, with the overlay's credit; "straight-line"
  in the label; only overlays already loaded (no new download); place page: the point overlays the catalog lists for
  the place's level, loaded on a button. Acceptance: unit tests for the distance and filter, e2e with axe, the
  `place-uat` and `gods-eye` budgets unchanged without the button.
- **R** (read Research 07 README "What the research found", `inventory.md`, the catalog's sources): a table of every
  Research 07 candidate: built (dataset ids) / not built and why; the next six candidates with the licence quoted from
  the publisher's page, format, coverage and the kind of builder. Docs only.

## Progress

- 2026-12-05: prepared while the wave 16 gate ran; ADRs 0054 and 0055 written (Proposed). Nothing launched: no phase
  0, no clones (owner: "wave 17 needs to be kept in mind and prepared for when I'll decide").
