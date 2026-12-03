# Agent plan for the session of 2026-12-02

How to split the next tasks in `ai_docs/status.md` across parallel Claude agents in one session.
Approved by the owner on 2026-12-02. Wave 1 started on 2026-12-02. A, B, C and D are merged, and `./build-test.sh`
passes (.NET 180, web 118, e2e 37). E (research) is merged too.

Wave 2 started on 2026-12-02 from a new baseline (`baseline2`) with four agents: **F** UAT tiles, **G** series (TEMPO,
census 7.12, ANOFM licence label), **H** OSM pharmacies and stops (ODbL, ADR-0018), **I** flood overlay (ADR-0017
reader, streaming RawStore; floods only, because the earthquake and risk-level layers are unusable). Shared
`Tiles/` code is changed additively by F, H and I. RawStore belongs to I. Owner decisions (2026-12-02): census
commercial use allowed, ExcelDataReader approved, target values above the limit rated red. A fifth agent, **J**
self-hosted basemap (Protomaps extract to z15 on localhost, host set by configuration), was added the same day.
Merged: G (byte-identical data, .NET 198), F (`./build-test.sh` passed: .NET 202, web 129, e2e 40, 1 skipped), H
and J (byte-identical OSM artifacts; `./build-test.sh` passed: .NET 238, web 151, e2e 42, 1 skipped).

Owner decisions (2026-12-02): POIs from **OpenStreetMap** (Geofabrik, ODbL, separate artifact). A **self-hosted
basemap** is approved, and `pmtiles extract` may be run. **ADR-0017** (FileGDB reader for the risk zones) is accepted
in advance, and the risk-zones FileGDB may be downloaded.

## 1. The next tasks and whether they can start

| # | Task (status.md order) | Can start now? | Why |
|---|---|---|---|
| 1 | INS reply (R-03): file it, adjust wording, review OGL-ROU-1.0 | **Partly** | The reply has not arrived. The OGL-ROU-1.0 review can be done now |
| 2 | God's Eye phase D, first street-level layer | **Partly** | POIs (OSM or Overture) and the basemap host need owner decisions. These need none: UAT boundaries as PMTiles, the risk-zones FileGDB reader ADR, the GISCO grid licence check |
| 3 | More datasets: Census 2021 by UAT, other TEMPO series | Yes | `TempoLocalityBuilder` covers any "category, county, locality" matrix. The census source and its licence must be checked first |
| 4 | Benzo(a)pyrene and metals on the air-quality overlay | Yes | Read the Directive 2004/107/EC annexes first |
| 5a | Eurostat flags (provisional/estimated) in tables and tooltips | Yes | Changes the artifact contract (amends ADR-0009) |
| 5b | Shareable URL state for Analytics | Yes | UI only |

## 2. How the agents are kept apart

Git worktrees **will not work**: `HEAD` (62b8043) does not have the ~90 uncommitted changes, and only the owner
commits. All agents in one tree **will not work either**: parallel `dotnet build` runs lock `obj/`, pipeline runs
race on `catalog.json` and `build-report.json`, and the e2e server uses the fixed port 4400.

So each agent gets an **APFS clone** of the repository in the session scratchpad (`cp -cR`). The disk is APFS, so
this is instant and copy-on-write, `node_modules` and `data/raw` included. Rules for every agent:

- Work only under its own clone. Never run git, and never write to the real repository.
- Build and test in the clone: `dotnet build`/`dotnet test` and `npm test`/`npm run lint`. No e2e and no
  `./run.sh` (port clashes). `build --only <id>` is allowed (it writes to the clone).
- Don't edit `ai_docs/status.md`, `handoff.md`, `index.md` or `Documentation/Roadmap/*`. The main session owns them.
- Use only the ADR number assigned below.
- Follow CLAUDE.md: cited sources only, problems go to `IssueLog`, licence of every new dependency or source,
  unit tests from real sample data, values checked by hand against the source.
- Report back: changed files (`diff -rq` against a baseline clone), test counts, how the values were checked, and
  open questions. Stop and report if a licence is unclear rather than guessing.

The **main session** is the integrator. It copies each agent's files into the real tree, merges the shared
registration files by hand (`SourceRegistry.cs`, `BusinessLogicDependencyInjection.cs`, `DerivedDatasets.cs`,
`Domain/Build/IssueCodes`, `interfaces/catalog.ts`), regenerates the published data in the real tree with
`build --only <id>` for each changed artifact, runs `./build-test.sh` (e2e included), checks the result in a browser,
and updates `status.md`, `handoff.md` and the roadmap.

## 3. Wave 1: five agents in parallel

Five agents at most, because parallel .NET builds are heavy (the last session saw load averages over 40).

| Agent | Task | Owns (writes) | Must not touch | Size |
|---|---|---|---|---|
| **A, air-quality** | #4 B(a)P, As, Cd, Ni (2004/107/EC) and Pb (2008/50/EC) from dataflow E1a 2024: annual means, data capture by the 2004/107 rules, rating against today's target values and the 2030 limits (2024/2881). Reuse the property groups. | `Overlays/AirQuality*`, its tests, the `air-quality-stations` overlay, an ADR-0013 note if needed, `Research/05` §4.2 | UI components other than `overlay-feature-card` | M |
| **B, flags** | #5a Carry Eurostat status flags (p, e, b, …) from JSON-stat into observations as an optional field. Show them in the Explore/UAT tables, map tooltips and the place dossier, with a legend of the flag codes. Drop the "not yet carried over" note. | `Domain/Observations`, `EurostatRegionalBuilder`, `ArtifactPublisher` (flag part), `geo-value-table`, `choropleth-map` tooltip, `place-dossier`, **ADR-0009 amendment** | `analytics/`, `compare-panel`, `correlation-panel`, `gods-eye` map layers | M |
| **C, analytics URL** | #5b Analytics state (selected places, indicators, period, tab) in query parameters, both ways, like God's Eye. Bad parameters fall back with a message. | `analytics/`, `compare-panel`, `correlation-panel`, `view-state` utils, their specs, `ai_docs/angular-frontend.md` (URL section) | Pipeline, other components | S |
| **D, census** | #3 Census 2021 by UAT. Find the official source (INS census results, data.gov.ro, TEMPO), verify its licence and its join key (SIRUTA), build one or two indicators (e.g. population by age band, households). Add a ratio only where an input already exists. | New builder in `Datasets/`, its tests, `Research/01-data-sources.md` entry, `ai_docs/api.md` if the pattern is new | Existing builders | L |
| **E, research** | No code. (1) Review the OGL-ROU-1.0 text against how TEMPO data is used, for step 4 of `06`. (2) Confirm or reject the GISCO 2021 grid licence (national exceptions for RO). (3) FileGDB reader options for the risk zones in .NET (licences, size, maintenance); draft **ADR-0017 (proposed)**. | `Research/06` (review section), `Research/05` §4 rows, `ADR/0017-*.md` (status *Proposed*) | All code | M |

Files that change in more than one agent: `SourceRegistry.cs`, `BusinessLogicDependencyInjection.cs`,
`interfaces/catalog.ts` and `catalog.json`. All of them are merged by the main session (the JSON is regenerated,
never merged by hand). `choropleth-map` belongs to B only.

## 4. Wave 2: after wave 1 is merged and green

| Agent | Task | Why later |
|---|---|---|
| **F, UAT tiles** | Known issue: UAT boundaries (1.9 MB gzip) as PMTiles, with `promoteId`/`sourceLayer` so feature-state recolouring keeps working in God's Eye and Explore `?level=lau`. ADR-0016 amendment. Check with screenshots. | It touches `choropleth-map` and `gods-eye`, which B changes in wave 1 |
| **G, TEMPO series** | One to three more UAT series through `TempoLocalityBuilder` (health units, other §4 candidates), plus ratios. | Same registration files and catalog as D. Easier to merge after D |
| **H, phase D layer** | The first street-level layer (POIs), on the owner's choice of source. | Waits on the owner's decision (section 5) |

## 5. Owner decisions that unblock more work

1. POIs: **OpenStreetMap** via Geofabrik (ODbL share-alike, separate artifact) or **Overture Places** (CDLA-Permissive-2.0).
2. Self-hosted basemap: is a host for a file of several hundred MB available, and may the `pmtiles extract` CLI be run once?
3. Risk zones: may the 966 MB FileGDB be downloaded into `data/raw` (only after ADR-0017 is accepted)?
4. Approve this plan: wave 1 as listed, or fewer agents.

## 6. Done for the session

- Every merged change passes `./build-test.sh` in the real tree (.NET, web and e2e counts recorded).
- New values checked by hand against the source. Screenshots for UI changes.
- `status.md`, `handoff.md`, `roadmap.md` and the touched ai_docs notes updated. Nothing committed: git is the owner's.
