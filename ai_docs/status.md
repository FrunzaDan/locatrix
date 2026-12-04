# Status (updated 2026-12-04, after wave 9)

Current state only. What was built and how each piece was checked: `Documentation/Roadmap/history.md`.
Where it goes next: `Documentation/Roadmap/roadmap.md` (workstreams, sequence, owner decisions).

## Snapshot

- Milestone 1 (static platform) is done. The pipeline runs in full in 18 min (3 GiB heap cap, peak 3.1 GB, 140
  steps, no failed step), and every value shown traces to a catalog source.
- Modular data (wave 8, roadmap workstream B):
  - a TEMPO, Eurostat regional, OSM count or ratio dataset is one JSON spec file (90 today: 22 TEMPO, 18 Eurostat,
    5 OSM, 45 ratio; ADR-0031, ADR-0036);
  - the country lives in a pack (`Countries/RO/`, `ICountryPack`, ADR-0032);
  - the published contract has JSON Schemas (`schema/`, 9 kinds) with TS types generated from them (ADR-0033);
  - `--only` rebuilds dependents, boundaries are kept when unchanged, and `build --changed` asks the sources
    (ADR-0034).
- Data (`src/UI/public/data`, 665 MB after wave 9, up from 341 MB):
  - 124 datasets and 998 indicators, 155 with a better/worse direction (ADR-0015; 141 added in wave 9, owner review
    pending);
  - 11 overlays (5 ODbL) and 29 sources;
  - levels: country, 8 development regions (NUTS 2, ADR-0035), 42 counties, 3,181 UATs;
  - by category: health 26, demographics 23, economy 23, infrastructure 13, education 10, labour 9, housing 8,
    transport 6, administration 2, environment 2, tourism 2.

  Every observation file, yearly part and overlay GeoJSON carries its credits (ADR-0025 amendment).
- Pages:
  - Dashboard.
  - Explore: region, county and UAT level (the two finest levels drill down); dataset, indicator, level, period
    and place are all in the link.
  - God's Eye: fill, overlays and bivariate mode, PMTiles, self-hosted basemap.
  - Datasets: detail page, CSV/JSON and Excel-sized parts with credits.
  - Analytics: compare up to 6 places; correlation in 2D and 3D, with written readings, 17 + 6 example questions,
    % change between periods (computed in the browser, ADR-0030), log axes, lag control, dot size by population,
    and any level with at least 3 places.
  - Data operations (build report).
- Cross-cutting:
  - every view is in the URL, with "Copy link" and notices for bad link values;
  - keyboard-usable maps with "Map keys" help and `?`, and table alternatives (WCAG 2.2 A/AA checked by axe);
  - source and Locatrix flags in words, including series breaks (GDP 2012; dwelling stock and floor area at the
    censuses: 1991, 2001, 2011, 2021);
  - coverage-gap hatching;
  - English and Romanian builds (`/en/`, `/ro/`; UI 790/790 and catalog texts 3,001/3,001 translated);
  - motion off under reduced motion.

## Last verified

- 2026-12-04 after wave 8: a full pipeline build (exit 0, 18 min) was byte-identical to the build before wave 8,
  apart from catalog `generatedAt` and the build report's timings and new fields. `./build-test.sh`: green (.NET 604, web 416, i18n 789/789, e2e 80 + 1 skipped).
- Geofabrik's https URL redirects to plain http; `HttpsUpgradeRedirectHandler` follows it over https, never plain
  http (checked live 2026-12-04: 200, 335 MB file of 2026-12-04).
- 2026-12-04 after wave 9: full pipeline build exit 0, 18 min, peak 3.1 GB, 140 steps (84 published, 56 partial,
  none failed); only the four datasets meant to change got new versions (dwelling stock and its ratio, MS hospital
  beds and its ratio). `./build-test.sh`: BUILDTEST9.
- Nothing since commit 400c1ae is committed; that includes waves 6–9. Git is the owner's.

## Known issues

- Size:
  - `public/data` (665 MB; T's TEMPO matrices +186 MB, A's age groups and land fund +129 MB) and the tile archives
    live in git until O7's bundle (release wave).
  - `ro-health-units-uat` is 81 MB (accepted, option c).
  - Time series and the 1999–2005 budget dossier still load most yearly files.
  - The 3D tab's echarts-gl chunk is ~1.8 MB, ~450 kB compressed (its ES build doesn't resolve, ADR-0028).
- Hosting: no production host chosen. It must answer Range requests with 206 (PMTiles, basemap); the basemap goes
  next to the app (owner).
- Pipeline:
  - The TEMPO API is undocumented (R-01); its pivot can hang or answer an empty 200.
  - A ratio spec's inputs (dataset and indicator ids) are checked only by a test, not when the build starts.
  - `--changed`: steps that share the local-budget cache may stay "unknown" (then they are built by default).
  - The JSON Schemas do not cover `.pmtiles`.
  - `CatalogLocaliserTests` read the published catalog, so a changed catalog text fails them until the data is
    rebuilt.
- Credits: boundary GeoJSON, `*.pmtiles` and `entities.json` carry none yet. Published files carry English credits;
  `/ro/` downloads write their own.
- Source gaps (all reported in the build report):
  - local budgets: 2015–2023 not on data.gov.ro; 647 old UAT names unmatched (kept in totals); the national
    county-council value leaves out Bucharest's General Council;
  - local-budget ratios: places with no denominator or missing a line (e.g. Vrancea 2008 VAT lines) are left out;
  - CNAS income tables are often inconsistent (not published);
  - Bac 2015 session 2 is not one-to-one (not published);
  - ANOFM Sep–Dec 2018 rate files are not used;
  - E1a marks unsampled days −1, so the BaP/metals 90 % capture can't be checked;
  - CERNELE is unmatched in `ro-health-units-uat` and in `ro-school-population` 1992–1995;
  - the health yearbook is read with INS's legend.
- Data notes not yet per value: population by domicile includes emigrants. UAT areas differ from INS's frozen 2014
  land fund (`ro-uat-land-fund`) by a median of 0.46 %; 828 of 3,181 differ by more than 2 % (country +0.001 %;
  measured 2026-12-04, wave 9).
- OSM coverage is uneven: pharmacies are mapped in 752 of 3,181 UATs, so the pharmacy-ratio quantile legend has 2
  classes.
- Map: small UATs vanish below zoom 4. The v4 sprite lacks `townhall` (one warning in Detailed). Offline, MapLibre
  logs "Unable to perform style diff" once while falling back.
- UI:
  - no dark mode;
  - God's Eye's `feature-table` count reads "1 points" and has no Romanian "de" after 20+ (waits for O1);
  - Explore's category filter and drill-down tab are not in the link.

## Open owner decisions

Listed with options in roadmap.md §Owner decisions (O1–O10):
- native-speaker review of the Romanian, and "de" after 20+;
- whether a ratio inherits a flagged input's flag;
- an OSM "lower bound" flag on sums, and "none mapped" out of ranks;
- the basemap/OSM questions from 2026-12-02;
- browser-computed per-capita, the production host, new sources, and M2 trigger 3.

New from wave 9 (agent-plan-2026-12-04c.md):
- the 141 new better/worse directions (ADR-0015 amendment, all cited or widely accepted): confirm or trim;
- a direction for the straight-line distances to the nearest hospital and pharmacy (ADR-0036);
- publish POP107D's 36 age groups by sex (~150 MB more; one DI line);
- the data size (665 MB) until O7's bundle.

Decided 2026-12-04: O5 yes (done in wave 8), O7 yes (release wave); the wave 7 questions keep the agents'
defaults; `ro-dwelling-stock` back to 1990 and AGR101B "official area" (both done in wave 9).

## Next tasks

1. Wave 10: place artifacts (D2), place pages and search (D1), D3, D9 (roadmap workstream D). Place artifacts also
   cut what a dossier loads, which matters more now that the data has doubled.
2. Data left from workstream C: C6/C7 need an ADR or owner decision; INSP's other tables; `tempo-locality` options
   for a non-Total extra dimension (AGR101B private land) and two-dimensional categories (age × sex).
3. Small: check ratio inputs when specs load; an e2e check that the `/en/` JSON download keeps the published file's
   credits.
