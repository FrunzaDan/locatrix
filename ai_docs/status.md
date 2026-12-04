# Status (updated 2026-12-04, after wave 13)

Current state only. What was built and how each piece was checked: `Documentation/Roadmap/history.md` and the
per-wave plans (`agent-plan-*.md`; wave 10 = `04d`). Where it goes next: `Documentation/Roadmap/roadmap.md`.

## Snapshot

- Milestone 1 (static platform) is done; M1.5 workstream D: D1–D5, D7–D10, D12 done (wave 10; wave 11: D4 per inhabitant /
  per km², D5 play and change map, D7 PNG/print/embed, D10 dashboard; wave 12: D12 dark mode, ADR-0040; `ai_docs/web-views.md`). Every value shown traces
  to a catalog source or is computed by an ADR-0030 formula and marked.
- Modular data (wave 8): spec files for known kinds (ADR-0031), a country pack (ADR-0032), JSON Schemas with
  generated TS (ADR-0033), dependents and `--changed` (ADR-0034). Since wave 10, ratio spec inputs are checked at
  start-up: every builder declares its `IndicatorIds`, and a bad input exits 2 naming the file.
- Data (`src/UI/public/data`, ~1.1 GB: 665 MB of datasets etc. + 455 MB of place files, all committed):
  - 132 datasets (wave 13: 8 derived, signed sums), 1,011 indicators, 163 with a better/worse direction (ADR-0015; the owner kept all of wave 9's), 11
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
- Wave 13 (no new data, ADRs 0041–0044): observed/modelled indicator kind (no modelled data yet); difference value
  view; 16 correlation templates incl. 4 "same thing, two sources" with a 45° line; `uat` + `municipality` on every
  point overlay and a place link on the feature card; two-source checks (`checks.json`, dashboard tile, Data
  operations); 5 God's Eye scenes (`catalog.scenes`); the catalog split into core, details and texts (English pages
  load 24 % of the old catalog bytes gzip, the Romanian dashboard 56.7 %: over ADR-0044's 55 %).
- Cross-cutting: every view in the URL; keyboard-usable maps; WCAG 2.2 AA checked by axe; flags in words; English and
  Romanian builds (1266/1266 UI texts).

## Last verified

- 2026-12-04, wave 13 (plan 04h, Progress has every number): plain `build` 19 min 17 s (150 steps ran after K's, D's
  and U's code changes; 90 published, 60 partial, 0 stale/failed), then 3.5 s (148 kept, `build-inputs.json`
  identical); `./build-test.sh` green: .NET 893/893, web 101 files (815 tests), i18n 1266/1266, e2e 162 passed,
  2 skipped (5.5 min). Bundle initial 687.92 kB (warning 680 kB, error 720 kB).

- 2026-12-04, wave 12 (plan 04g, Progress has every number): plain `build` 15 min 11 s (every step once after S's code
  change, under agent load), then 23.7 s (139 kept; `build-inputs.json` identical); `./build-test.sh` green: .NET
  789/789, web 90 files (737 tests), i18n 1108/1108, e2e 143 passed, 2 skipped (incl. the new performance budget and
  dark-mode specs).

- 2026-12-04, after roadmap O11 (tenth session): `./build-test.sh` green: .NET 777/777, web 87 files (692 tests),
  i18n 1094/1094, e2e 121 passed, 1 skipped; the Explore keyboard test 12/12 alone (it had failed 4 of 12 before).

- 2026-12-04, wave 11 (plan 04f, Progress has every number): plain `build` 6 min 30 s (every step once after R's
  code change), then 2.5 s (139 kept); `build-report.json` ~2.9–3.0 MB + `build-inputs.json` 2.7 MB; `./build-test.sh`
  4 min 36 s: .NET 777/777, web 87 files (687 tests), i18n 1091/1091, e2e 121 passed, 1 skipped.

- 2026-12-04, wave 11a (plan 04e):
  - full pipeline build on the real tree: exit 0, **6 min 36 s**, 141 steps ran, the flood analysis read from the disk
    cache. It changed only `build-report.json` and the place files: 3,224 rewritten once in the new dataset order,
    plus the new `places/RO/.state.json`;
  - a second plain `build`: **2.8 s**, 139 steps kept, published files byte-identical apart from `build-report.json`;
  - `build --only ro-tourism-intensity`: 2.0 s;
  - `./build-test.sh`: 4 min 04 s (3 min 49 s before the wave, under different load). .NET 771/771, web 71 files
    (559 tests), i18n 977/977, e2e 100 passed, 1 skipped.
- 2026-12-04, wave 10:
  - full pipeline build: exit 0, 19 min, 141 steps (85 published, 56 partial, 0 failed). No dataset version changed;
    the geography credits, 3 overlay PMTiles, the changelog and the place files did;
  - `./build-test.sh`: .NET 727/727, web 71 files (559 tests), i18n 976/976, e2e 100 passed, 1 skipped. Three e2e
    locators were made unambiguous after the new search box, position list and distribution strip; the app was not
    at fault.

## Known issues

- Wave 11 (details in plan 04f and `ai_docs/web-views.md`):
  - one full run of `./build-test.sh` failed 5 e2e tests with 404s and a missing `dist/.../data/catalog.json`
    mid-run; not reproduced since (cause unknown). Its keyboard failure was two races, fixed after O11: a late
    "Centre of the map" talked over a selection, and Explore's own URL echo undid a quick N then P;
  - `build-inputs.json` (2.7 MB, never read by the app) ships in `dist/` with the data (owner, 2026-12-04); commit it
    together with `build-report.json` (a report without it makes every step run once, ~6–13 min);
  - image downloads: the CORS notice is untested against a real basemap host; the height cap (4,096 px) is unit-tested
    only; a column whose words alone are wider than the card can still break mid-word;
  - change map: a break between the two ends is caught only when an end carries it;
  - per inhabitant in Explore's drill-down with a county-only population (`ro-population-nuts3`) shows "–" for every
    municipality without saying why (pick a population that holds the municipalities).
- Wave 12 (plan 04g):
  - dark mode (ADR-0040): sequential ramps are lifted in dark, not reversed (owner's call); the plain basemap's dark
    flavor is `black`; the public fallback basemap stays light; a print opened from dark may catch a canvas chart
    before it is redrawn light; the bivariate grid's "both high" cell is 2.15:1 on dark;
  - an expired flood package (after 2027-02-24) makes every build exit 1 (error issue on a kept step); a `--changed`
    run that builds nothing does not check validity;
  - performance budgets are exact for one build: a rebuild after `npm ci` changed the dashboard's JS (656 → 800 kB
    raw) until regenerated (`UPDATE_BUDGET=1`); the catalog (1.8 MB) loads on every page;
  - host samples: only `_headers` was run (locally); nginx and Caddy samples are untested; `E2E_BASE_URL` untested;
  - data bundle (ADR-0039, proposed): `build.sh` does not fetch yet (the owner's switch step).

- Size and git:
  - `public/data` is ~1.1 GB in git, place files included (owner, 2026-12-04). Every dataset rebuild rewrites ~3,200
    place files (~88 MB compressed in history). This is fixed by O7's data bundle (release wave).
  - `ro-health-units-uat` is 81 MB (accepted). The catalog (1.77 MB) is now the largest download on a place page.
  - The 3D tab's echarts-gl chunk is ~1.8 MB, ~450 kB compressed (ADR-0028).
- Build speed (after wave 11a, ADR-0038):
  - a change in `Datasets/` or `Overlays/` reruns every source step once (~6 min with the flood cache);
  - any BusinessLogic change rebuilds the boundaries (MVID) and the place files (~30 s);
  - `--refresh` recomputes the flood analysis (~12 min);
  - `build-report.json` is 5.7 MB (was 2.9 MB) because of the per-step source file lists;
  - a population dataset version change rebuilds every place file (~15–70 s).
- Hosting: no production host chosen (O8); `Documentation/Hosting.md` and `tools/host/check-host.sh` list and check every
  rule (Range/206, languages, compression, caching, framing).
- Pipeline:
  - The TEMPO API is undocumented (R-01); its pivot can hang or answer an empty 200.
  - `--changed`: steps that share the local-budget cache may stay "unknown"; `--changed` does not notice code changes.
  - `CatalogLocaliserTests` read the published catalog, so a changed catalog text fails them until the data is
    rebuilt.
  - Retired builders: the catalog keeps their entries (ADR-0034); the changelog records `removed` once (wave 12).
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
- the production host, new sources, and M2 trigger 3;
- after wave 13 (plan 04h): the Romanian catalog bytes (56.7 % vs ADR-0044's 55 %: move indicator descriptions to the
  details, or accept); V's rule leaving series-break places out of the difference view; 1,911 UAT-years with beds but
  0 hospitals in INS (reported, not fixed); the 680 kB bundle warning (687.92 kB); Romanian of `checks.json`/scenes;
Decided 2026-12-04 (tenth session, after wave 11): roadmap O11 (`build-inputs.json` in `dist/`; per inhabitant: the
level's year, else the place's latest earlier; the played legend names its average; tiles link to the dataset list;
monthly/quarterly movers vs a year earlier; only `/embed/*` framable). Done the same session.

Decided 2026-12-04 (ninth session, after wave 11a, "go with your recommendations"):
- wave 11 (plan 04f), the first option of each question: O6 yes (per capita and per km² computed in the browser, an
  ADR-0030 amendment); the level's first population, same year else the latest earlier, named; one fixed colour scale
  while playing; Dashboard movers at county level, computed and marked; `/embed/map` (maps only, no tracking); a
  credits footer drawn into PNGs;
- `places/RO/.state.json` is committed with the place files;
- the build report's per-step source file lists move to a sidecar file (wave 11, agent R);
- code groups stay per folder for now (correctness first); revisit if the ~6-min reruns hurt.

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

1. Wave 13 is done (plan 04h). Next: wave 14, cheap new data (sketch in plan 04h; ADR-0045 point counts first),
   then 15 (new kinds) and 16 (live). Wave 13 leftovers: Analytics opens a modelled indicator on its latest period
   (apply `defaultPeriod`); the Romanian catalog bytes; the bundle warning.
2. Data: C6/C7 need an ADR or owner decision; INSP's other tables; `tempo-locality` options for a non-Total extra
   dimension and two-dimensional categories; the owner's candidate sources (Research 07: link check done; licences,
   formats and coverage being researched).
