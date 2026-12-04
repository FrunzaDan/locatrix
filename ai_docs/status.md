# Status (updated 2026-12-04, after wave 10)

Current state only. What was built and how each piece was checked: `Documentation/Roadmap/history.md` and the
per-wave plans (`agent-plan-*.md`; wave 10 = `04d`). Where it goes next: `Documentation/Roadmap/roadmap.md`.

## Snapshot

- Milestone 1 (static platform) is done; M1.5 workstream D is half done (D1, D2, D3, D8, D9 in wave 10). Every value
  shown traces to a catalog source.
- Modular data (wave 8): spec files for known kinds (ADR-0031), a country pack (ADR-0032), JSON Schemas with
  generated TS (ADR-0033), dependents and `--changed` (ADR-0034). Since wave 10, ratio spec inputs are checked at
  start-up: every builder declares its `IndicatorIds`, and a bad input exits 2 naming the file.
- Data (`src/UI/public/data`, ~1.1 GB: 665 MB of datasets etc. + 455 MB of place files, all committed):
  - 124 datasets, 998 indicators, 163 with a better/worse direction (ADR-0015; the owner kept all of wave 9's), 11
    overlays (5 ODbL), 29 sources; levels country, 8 development regions, 42 counties, 3,181 UATs;
  - **place files** (ADR-0037): `places/RO/<level>/<id>.json`, 3,232 files, every indicator's series for one place
    with its latest rank (ties share), percentile, population-band rank, country value, peers' mean, neighbours and
    missing datasets. A UAT page loads 167 KB instead of 174 MB;
  - `changelog.json` (ADR-0034 amendment): versions added/changed/removed per build, seeded from version dates;
  - credits in every observations file, overlay GeoJSON, boundary GeoJSON, `entities.json` and PMTiles metadata.
- Pages: Dashboard ("Recently changed" card), Explore (distribution strip in the legend and side panel, place-page
  link), God's Eye (dossier from place files, band rank), Datasets ("Last changed / last checked"), **place pages**
  `/places/<id>`, Analytics (compare reads place files), **About** `/about` (methodology, colours, flags, privacy,
  directions, sources), Data operations. **Global search** in the shell (places, datasets, indicators; `/`).
- Cross-cutting: every view in the URL; keyboard-usable maps; WCAG 2.2 AA checked by axe; flags in words; English and
  Romanian builds (976/976 UI texts).

## Last verified

- 2026-12-04, wave 10:
  - full pipeline build: exit 0, 19 min, 141 steps (85 published, 56 partial, 0 failed). No dataset version changed;
    the geography credits, 3 overlay PMTiles, the changelog and the place files did;
  - `./build-test.sh`: .NET 727/727, web 71 files (559 tests), i18n 976/976, e2e 100 passed, 1 skipped. Three e2e
    locators were made unambiguous after the new search box, position list and distribution strip; the app was not
    at fault.

## Known issues

- Size and git:
  - `public/data` is ~1.1 GB in git, place files included (owner, 2026-12-04). Every dataset rebuild rewrites ~3,200
    place files (~88 MB compressed in history). This is fixed by O7's data bundle (release wave).
  - `ro-health-units-uat` is 81 MB (accepted). The catalog (1.77 MB) is now the largest download on a place page.
  - The 3D tab's echarts-gl chunk is ~1.8 MB, ~450 kB compressed (ADR-0028).
- Build speed (plan `agent-plan-2026-12-04e.md`, wave 11a):
  - a full pipeline build takes ~20 min. 714 of its 1,088 s are the flood analysis of an unchanged 2026 IGSU file,
    and a plain `build` recomputes every step even when nothing changed;
  - every `--only <dataset>` adds ~75 s for the place files.
- Hosting: no production host chosen; it must answer Range requests with 206 (PMTiles, basemap).
- Pipeline:
  - The TEMPO API is undocumented (R-01); its pivot can hang or answer an empty 200.
  - `--changed`: steps that share the local-budget cache may stay "unknown"; `--changed` does not notice code changes.
  - `CatalogLocaliserTests` read the published catalog, so a changed catalog text fails them until the data is
    rebuilt.
  - Changelog `removed` never fires: the runner keeps catalog entries of builders that no longer exist.
  - "Last checked" shows only after a `build --changed` run, and loads the 2.9 MB build report.
- Credits: the development-region boundaries are unions Locatrix computes from the counties; neither the file nor the
  download credit says so. Published files carry English credits; `/ro/` downloads write their own.
- Source gaps (all reported in the build report):
  - local budgets 2015–2023 are not on data.gov.ro; 647 old UAT names are unmatched (kept in totals); the national
    county-council value leaves out Bucharest's General Council; local-budget ratios leave out places with no
    denominator or a missing line;
  - CNAS income tables are inconsistent (not published); Bac 2015 session 2 is not one-to-one (not published);
  - ANOFM Sep–Dec 2018 rate files are not used;
  - E1a marks unsampled days −1;
  - CERNELE is unmatched in `ro-health-units-uat` and in `ro-school-population` 1992–1995;
  - the health yearbook is read with INS's legend.
- Data notes: population by domicile includes emigrants. UAT areas differ from INS's 2014 land fund by a median of
  0.46 %. OSM coverage is uneven (pharmacies mapped in 752 of 3,181 UATs).
- Map: small UATs vanish below zoom 4. The v4 sprite lacks `townhall`. Offline, MapLibre logs "Unable to perform
  style diff" once.
- UI:
  - no dark mode;
  - Explore's category filter and drill-down tab are not in the link;
  - the About page finds privacy notes by words (the catalog has no suppression field);
  - the place page shows position words, not the strip, because one place file lacks the peers' values;
  - search's `/` does nothing for the moment before the deferred box loads;
  - the e2e God's Eye "derived indicator" test was near its 15 s limit under load.

## Open owner decisions

Listed with options in roadmap.md §Owner decisions (O1–O10):
- native-speaker review of the Romanian, now including the new place-page, search, position, About and what's-new
  texts, and "de" after 20+;
- whether a ratio inherits a flagged input's flag;
- an OSM "lower bound" flag on sums;
- the basemap/OSM questions from 2026-12-02;
- browser-computed per-capita, the production host, new sources, and M2 trigger 3.

Decided 2026-12-04 (eighth session):
- all 141 wave 9 directions kept, and the OSM distances are lower-is-better;
- POP107D age by sex waits for O7;
- place files hold full series, are committed (after first choosing out of git the same day), and ties share
  ranks;
- wave 11a uses mixed models (Sonnet for D, C and T; Opus for K and N), dev scripts in the repo, and the flood cache
  under `data/raw`;
- pipeline steps run only when something they depend on changed (sources, spec, input datasets, code); flood zones
  and protected areas are no longer rebuilt every time.

## Next tasks

1. **Wave 11a, faster development** (`agent-plan-2026-12-04e.md`, decided):
   - K: skip unchanged steps on a plain `build` (input fingerprints) and a flood-analysis disk cache;
   - N: incremental place files;
   - T: wave tooling in `tools/agents/`;
   - D: docs diet;
   - C: `check.sh`, test traits and e2e workers.
2. Wave 11: D5 time, D4 per-capita (O6), D7 exports, D10 dashboard.
3. Data: C6/C7 need an ADR or owner decision; INSP's other tables; `tempo-locality` options for a non-Total extra
   dimension and two-dimensional categories.
