# History

What each wave built and the checks it ended on. One section per wave, newest last. The running wave has its own plan
(`agent-plan-<date>.md`); when it is done, its summary moves here and the plan is deleted (`ai_docs/agent-waves.md`).
The per-wave plans of waves 1–15 were folded in here on 2026-12-05.

## Milestone 1 and waves 1–2 (2026-12-02)

- Docs, ADRs 0001–0013, a .NET pipeline publishing static artifacts and an Angular SPA reading them (ADR-0001).
- Pages: Dashboard, Explore (choropleth, rankings, trend, CSV/GeoJSON), Datasets, Analytics (compare, correlation),
  Data operations, God's Eye (fills by county then UAT, dossier, search, URL state; overlays ADR-0013).
- Data: Eurostat regional, INS TEMPO per UAT (dwellings, tourism, school population, vital events, medical staff,
  dwelling stock), census 2021 (ages, dwellings; ExcelDataReader, MIT), ANOFM (OGL), air quality from EEA E1a (every
  pollutant, rated against EU limits today and 2030), ANM stations, USGS earthquakes, protected areas, OSM pharmacies
  and stops (ODbL, own PBF reader, ADR-0018), derived ratios (ADR-0012).
- Better/worse colours (ADR-0015), Eurostat flags in words (ADR-0009), own PMTiles writer and UAT boundary tiles
  (ADR-0016), self-hosted Protomaps basemap (ADR-0019), bad-link notice, data disclaimer.
- Checks: .NET 238, web 151, e2e 42.

## Wave 3 (2026-12-03): more open Romanian sources

- Floods from IGSU's FileGDB (ADR-0017, own reader), exams EN/Bac per UAT (ADR-0020, < 10 candidates withheld), local
  budgets 1999–2014 and 2024 (ADR-0021), county series (vehicles, beds, health units, CNAS), TEMPO health and networks,
  the population grid (ADR-0022). Large datasets split per year with manifests (`coverage`, `earlier`).
- Checks: .NET 455, web 176, e2e 42; a full build from scratch identical to the published data.

## Wave 4 (2026-12-03): ids, credits, flags, accessibility

- UAT ids `RO_<SIRUTA>` with former ids (ADR-0023); credits in every download (ADR-0025); flags everywhere and series
  breaks; keyboard maps and table alternatives (ADR-0024), axe WCAG 2.2 AA on every page.
- Checks: .NET 468, web 246, e2e 54.

## Waves 5–6 (2026-12-03): Romanian

- `$localize`, one build per language `/en/` and `/ro/` (ADR-0026); every page translated; catalog texts in Romanian
  from the pipeline (ADR-0029); a missing translation fails the build. Small UI work: new-tab links, Excel parts, map
  keys help, OSM coverage gaps (ADR-0027). Correlation examples and the 2D/3D tabs (ADR-0028), rating colours, motion.
- Checks: .NET 497, web 366, e2e 74.

## Wave 7 (2026-12-04): open work (workstream A)

- Explore period and place in the URL; credits inside every published file; correlation options computed in the
  browser (ADR-0030); budget ratios, UAT area and density.
- Checks: .NET 522, web 416, i18n 789, e2e 80.

## Wave 8 (2026-12-04): modular data (workstream B)

- Dataset spec files (ADR-0031), the country pack (ADR-0032), JSON Schemas with generated TS (ADR-0033), dependents
  and `--changed` (ADR-0034). A full rebuild was byte-identical to the one before.

## Wave 9 (2026-12-04): more data on spec files (workstream C)

- 11 TEMPO UAT matrices with ratios, ages by sex, development regions (ADR-0035), 16 Eurostat datasets, OSM counts and
  distance to the nearest hospital/pharmacy (ADR-0036), health lists. Data: 66 → 124 datasets, 460 → 998 indicators.

## Wave 10 (2026-12-04): place files, place pages, search

- Place files (ADR-0037: one place's every series, rank, percentile, band rank), `/places/<id>`, global search,
  distribution strip, About page, changelog and freshness. A UAT page reads 167 KB instead of 174 MB.
- Checks: .NET 727, web 559, i18n 976, e2e 100; full build 19 min.

## Wave 11a (2026-12-04): faster development (ADR-0038)

- Unchanged steps skipped (a no-change build 2.8 s instead of ~20 min), the flood cache, incremental place files, wave
  scripts in `tools/agents/`, `check.sh`, the notes split to ≤ 60 lines.
- Checks: .NET 771, web 559, i18n 977, e2e 100.

## Wave 11 (2026-12-04): time, per inhabitant, take-away, dashboard

- Play through periods and the change map (D5), per inhabitant / per km² in the browser (D4, ADR-0030 amendment),
  PNG, print and `/embed/map` (D7), the dashboard rework (D10), the build report's source lists in a sidecar.
- Checks: .NET 777, web 687, i18n 1091, e2e 121.

## Wave 12 (2026-12-04): release readiness

- Data bundle tooling (ADR-0039, proposed; data stays in git for now), dark mode (ADR-0040), host checker and samples
  (`Documentation/Hosting.md`), e2e performance budgets, the flood package's validity check.
- Checks: .NET 789, web 737, i18n 1108, e2e 143.

## Wave 13 (2026-12-04): no new data (ADRs 0041–0044)

- Observed/modelled kind, the difference view, derived signed sums, `uat` on every point overlay, two-source checks,
  5 God's Eye scenes, 16 correlation templates, the catalog split into core, details and texts.
- Checks: .NET 893, web 815, i18n 1266, e2e 162.

## Wave 14 (2026-12-04): cheap new data (ADR-0045)

- 23 datasets: 7 TEMPO per UAT, `tempo-county` with 7 county datasets, ANCPI cadastre monthly, teachers, PNRR
  chargers, INP museums and worship, rail service; `point-count` (FIRMS, earthquakes, monuments); overlays by year and
  line overlays (ANAR rivers, lakes, dams, rail stations). Research 08: no per-UAT crime source exists.
- Checks: .NET 1028, web 845, i18n 1274, e2e 169; 155 datasets.

## Wave 15 (2026-12-04/05): new kinds (ADRs 0046–0049)

- Public money (EU projects, MDLPA programmes, SEAP; one `UatNameMatcher`), RO-ADAPT climate projections (modelled,
  with a model band), APIA land, elections (turnout 2009–2025, mayor's party), census identity, justice per county,
  deputies per county (the only named people), 18 categories, sensitive and categorical indicators without rank,
  place-page sections, one description file per dataset, large-file reads.
- Checks: .NET 1311, web 920, i18n 1319, e2e 184; 182 datasets, 1,288 indicators, 52 sources.

## Wave 16 (2026-12-05): live, timetables, elections, the Senate (ADRs 0050–0053)

- Live USGS earthquakes in God's Eye (browser-direct, off by default, "Live · not checked by Locatrix", History | Now;
  ADR-0050); scheduled trains from the published timetables (`timetables/RO.json`, a 24 h clock, next departures;
  ADR-0051); webcams: none passes the allow-list (Research 09, ADR-0052); no proxy yet (ADR-0053).
- Data: POIM EU money per county; RO-ADAPT to 2 decimals; K's four TEMPO justice and unemployment datasets; parliament
  2012 and presidential 2019 turnout; voters by age group and sex 2019–2025; national-minority deputies and the 2024
  Senate (134 senators). AEP matching moved to the shared `UatNameMatcher`.
- Web: justice and programme-money cautions; correlation notes in CSV/PNG; `checks.json` loaded on scroll (a jump past
  its marker now counts as seen); lighter Analytics defaults (3D 1.17 MB → 0.31 MB gzip). Research 10 (ANCOM, ANRE,
  Urban Atlas, building age, city GTFS).
- Checks: .NET 1364, web 1001, i18n 1421, e2e 199 + 2 skipped; 192 datasets, 1,427 indicators, 53 sources; bundle
  initial 643.00 kB.

## Audit fix wave (2026-12-05): bug hunt, performance audit and fixes

- Audit (3 agents, each finding proved by a failing test, FE/BE re-run by CT): 21 findings. Fixes (6 agents in clones):
  - Pipeline: a dataset whose publish throws fails alone (`build.failed`), the run still writes its report and catalog;
    every number parse goes through `Text/Numbers.TryParseFinite` (NaN/±∞ refused; `Architecture/NumberParsingTests`),
    non-finite values dropped at publish (`observation.non-finite`); `build.empty`; atomic artifact writes (temp file +
    move); a kept dataset's `observations.json` must parse with the catalog's id/version and its yearly files exist;
    `--changed` with nothing changed still checks validity; a validity check that throws (incl. `FloodValidity`) leaves
    `source.validity-unknown`; unknown or valueless CLI options exit 2.
  - Performance: place files incremental on a plain build (20.8 s → ~3 s); boundaries fingerprinted by
    `StepCode.BoundariesHash` (ADR-0038 amendment), not the MVID; UAT polygons and protected areas parsed once per run
    (`RunMemo`, 16.7 s → 4.1 s, peak heap 868 → 718 MB).
  - Web: God's Eye scenes (focus after Leave, Back while loading, a second scene while loading: `UrlWrites.forget()`),
    `trains=1` in the URL and off when leaving the page; dashboard headline deltas in pp for `%` units; place-name
    collation from `countryContent.collation`; "pp" translated in difference views; a dev-proxy page instead of a blank
    502 under a one-language `run.sh`; an e2e helper re-reading `entities.json` 3,182 times (the one red e2e test).
  - Scenes: `CatalogScenes` refuses a level or compare period God's Eye would not show. Timetable days (CT-02): not a
    bug (no `Zile` documentation; the data proves the reading); bit 7 left unread, reported as info
    `timetables.holiday-bit` (assumed).
- Checks: .NET 1459, web 1012, i18n 1421, e2e 203 + 2 skipped; bundle initial 643.10 kB; a plain rebuild into a copy
  of the published data: 0 data files differ.
