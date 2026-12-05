# Roadmap

What is left to do and what waits for the owner. Done work: [history.md](history.md). Current state and known issues:
`ai_docs/status.md`. A prepared or running wave: `agent-plan-<date>.md` in this folder.

## Where we are (after wave 16, 2026-12-05)

Milestone 1 (static data platform) is done and well past its scope: 192 datasets, 1,427 indicators, 17 overlays and
53 cited sources at country, region, county and UAT level; place pages, search, God's Eye, Analytics, English and
Romanian, WCAG-checked; live earthquakes and scheduled trains in God's Eye. Still static (ADR-0001): no backend has been needed. Nothing is released yet.

| Milestone | Goal | State |
|---|---|---|
| M1 Static data platform | Real Romanian data end to end, every number cited | Done 2026-12-03 |
| M1.5 Public static release | Host, data out of git, Romanian reviewed | Owner-led; data bundle being switched on (ADR-0039) |
| M2 Platform backend | API, PostgreSQL/PostGIS, jobs, geography versioning, auth, a proxy for live feeds | When a trigger holds |
| M3 Private data, advanced analytics | Uploads, spatial joins, composite indices, a second country | Later |

M2 triggers (`Research/04-backend-assessment.md`): auth, uploads, spatial queries at run time, over ~10 MB per view,
admin-triggered imports, a source that cannot be reduced to aggregates at build time (O10), and a live source that
needs a key or a proxy (ADR-0053, proposed).

## Open work

**Wave 17 is prepared, waiting for the owner's go** (`agent-plan-2026-12-05b.md`; ADRs 0054, 0055): city GTFS per
UAT, census building age per county, the Senate before 2024, locals 2008 and 2016, declared checks in spec files,
train-clock leftovers, "nearby" points, Research 11. Other sessions may do other work meanwhile.

Candidates after wave 17 (each needs its licence checked by the agent):
- **Data:** the ranked sources left in Research 07 (Research 11 will list them) (`07-candidate-sources/README.md`); ANM daily climate grids (needs a NetCDF reader, ADR first); CORINE
  land cover shares (tooling ADR first); ONRC companies per UAT (DPIA first, O9); local budgets 2015–2023 (not on
  data.gov.ro; search the publishers' own sites).
- **Pipeline:** indicator concepts
  (`population.resident`, cited reference values) so more indicators can say better or worse with a citation.
- **Site:** map questions (guided views that ask and point, never state a result); Explore's category filter in the link (only if the owner wants it).
- **Release (owner-led):** a host (`Documentation/Hosting.md`, `tools/host/check-host.sh`); the data bundle's release and the
  two git steps (ADR-0039, `tools/data/`; the code side is done); native-speaker review of the Romanian; scheduled `build --changed` and basemap refresh in
  the owner's CI; the IGSU flood package expires 2027-02-24 (builds warn from 2026-12-26).

## Not possible now (and why)

- Crime per UAT: no source publishes it (Research 08); county only. A Law 544/2001 request is the owner's to send.
- Webcams: no source passes ADR-0050's allow-list (Research 09); at most a link out.
- Aircraft, ANM warnings, transit GTFS-RT: need a key or a proxy (no CORS); wait for M2 (ADR-0053).
- Building age per UAT: census 2021 publishes it by county only.
- ANRE energy per UAT: no official file found; ANCOM coverage only inside consultation PDFs; Urban Atlas pages
  unreachable to tools (Research 10). Reading them in a browser is the owner's.
- Bucharest's general mayor 2024: no AEP file found.

## Owner decisions open (recommendation first)

| # | Decision | Options |
|---|---|---|
| O1 | Romanian review | A native speaker before release; "de" after 20+ decided then |
| O2 | A ratio inherits an input's flag | Opt-in per ratio (`CarriedFlags`, today) / always / never |
| O3 | OSM sums at county/country level | Flag as "lower bound", keep "none mapped" out of ranks / leave |
| O4 | Basemap/OSM leftovers (2026-12-02) | Clip margin, stops as tiles, ODbL line in Analytics CSVs, operator names |
| O8 | Production host | Any static host with Range/206, basemap beside it |
| O9 | New sources | ONRC aggregates after a DPIA; NetCDF and CORINE tooling ADRs |
| O10 | M2 trigger 3 | Reword to "a source that cannot be reduced to aggregates at build time" (ADR-0053) / keep |
| O20 | Dark mode leftovers (wave 12) | Sequential ramps lifted in dark (today) / reversed; plain dark basemap `black` / `dark`; an expired flood package fails the build (today) / warns |
| O19 | Waves 15–16 questions, **taken at the recommendation, marked "assumed"** | POIM per county; one description file per dataset; no country values on county/UAT pages; no comparison words on sensitive values; `checks.json` on scroll; RO-ADAPT `txge35`, `hwd`, 1971–2000 reference, 2 decimals; misplaced rail stations flagged; SEAP 2026 after Q4; indictment and programme-money notes; person-named parties by abbreviation; USGS live only, no proxy, no webcam layer; scheduled trains from timetables; elections 2012/2019, voters by age and sex (counts and shares, one dataset per election type); minority deputies and the Senate. The owner may overturn any |
| ADRs | Proposed, waiting for acceptance | 0046–0049 (wave 15, implemented), 0050–0053 (wave 16, implemented), 0054–0055 (wave 17, prepared) |
| Wave 16 | Assumed in the wave | National-minority deputies as `Minorități naționale` (no place); senators with party now only; all 21 ends of suspect rail stretches flagged; the train clock not in the URL (wave 17 C); voters by age kept as counts and shares; the live layer's "failed" rule as N read ADR-0050 |
| Audit fixes | Assumed in the wave (2026-12-05) | Timetable `Zile` bit 7 ("also on holidays"?, undocumented) left unread and reported as info `timetables.holiday-bit` (R 4416, 7035, 7036) / read it (fixes 4416 only); a truncated yearly file not caught by the keep check (atomic writes + `PublishedData` test) / hash every part per build (~1.3 s); polygons released under memory pressure / at a fixed point after the overlays |
| Live | USGS events taken from other agencies' catalogues | Shown live, not stored, not filtered (today) / filter to USGS's own network |
| Licence | NASA's licence page answers 403 to tools | The owner reads it in a browser (Research 07's quote in use) |

Decided rules the work follows are in `ai_docs/handoff.md` ("Owner rules").

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R-01 | TEMPO's API is undocumented; its pivot can hang or answer empty | Shape checks, retries, raw cache, fail loudly; rebuild when INS answers |
| R-02 | data.gov.ro publishers change layouts | Header detection, range checks, per-dataset failure |
| R-05 | Administrative changes break series | Former ids kept (ADR-0023); geography versioning in M2 |
| R-06 | Basemap availability | Self-hosted extract, OpenFreeMap fallback, boundaries only last |
| R-07 | Artifacts outgrow the browser budget | Per-year files, place files, e2e budgets; an API at the trigger |
| R-08 | ONRC holds personal data | Aggregates and company columns only, DPIA first |
| R-11 | Aggregated sources mix licences (USGS ComCat) | Yearly overlay: only `net = us`; live: shown, not stored |
| R-12 | Generated data in git (1.7 GB) | Data bundle outside git (ADR-0039, accepted 2026-12-05; the owner's release and git steps) |
| R-13 | A source package expires (IGSU floods 2027-02-24) | Raw cache rebuilds it; stale status; build warns first |
| R-14 | Spec files grow into a home-made language | Only existing builder kinds; strict loader and schema |
| R-15 | A source redirects https to http | Same-host retry over https only; otherwise fail loudly |
