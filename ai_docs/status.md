# Status (2026-12-22)

Current state only. Next and owner decisions: `Documentation/Roadmap/roadmap.md`. No wave is running.

## Snapshot

- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint. Last full build (every step, 2026-12-21): 306 steps, 0 failed, 0 stale, 562 s with web checks running beside
  it (445 s alone with 301 steps), peak RSS 2.0 GB; a no-change plain build keeps 297 steps (geography and
  catalog texts always run).
- Data (`src/UI/public/data`, 1.4 GB in 10,753 files, contract 5 (ADR-0094); the pin is `data-bundle.json`, still without the vote, education, road, railway, airport, passenger and goods datasets): 268 datasets,
  2,469 indicators, 26 overlays, 99 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, relations (ADR-0090), the knowledge file ([knowledge](knowledge.md): 149 concepts, 1,674 relations, 4 themes), twins, checks, content and examples, MPs, rail timetables, 29 city GTFS feeds, a station-to-place index, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Explore, God's Eye, Datasets, category pages, place pages ("Understand this place"), Find,
  Compare (up to three places), Analytics (compare, correlation 2D/3D with computed axes and the evidence ladder, Groups, Links found, Gaps, Clusters,
  Stand-outs, Relations), About, Data
  operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.

## Last verified

2026-12-22, data package prepared, **not released** (the pin is unchanged): plain build of 315 steps, 0 errors, only timestamps
changed; `../locatrix-data-bundles/2026-12-22T16-27-14Z` (212 MB, 10,783 files, 268 datasets), unpacked copy identical. Full e2e on
this data: 282 + 27 passed, 2 skipped. City feeds that end 2026-12-30/31 leave the next build, so a new package is due in January.

2026-12-22, eight correlation examples moved to the 2021 census year (pupils per teacher: 2020), questions and notes in both
languages; one note wrongly said local budgets of 2022 and 2023 are not published. Only the two example files changed. .NET 2984,
web specs of analytics and place 645, e2e of the examples, correlation and themes 25 passed.

2026-12-22, links compare figures of the closest years (ADR-0101; [analytics-links](analytics-links.md)): at most 10 years apart, at
most 20 links per dataset. 539 links (449 county, 90 UAT), 385 of one year (180 before), 109 three or more apart (249 before); all
recomputed by a separate script from the published values: 0 wrong. Only `links.json`, `knowledge/RO.json` and build reports
changed. The web shows the pattern's years and the place's values of those years. .NET 2984, web 2917, lint, format, i18n strict.
e2e: full run 281 + 27 passed, 2 skipped, 1 failed (the matrix test compared a cell of the latest years with a link of other
years; the matrix's key now says they can differ, the test sets one year), then matrix, links and correlation specs: 15 passed.

2026-12-22, two ways to the connected data: a link under each theme value on a place's page and a counted line at the top of a
value's details ([value-details](value-details.md)); the dialog's title and close button stay while it scrolls. Also fixed: a
shared Gaps link lost its theme filter (`gtheme`) when the examples loaded late. Web 2904, lint, format, i18n strict. e2e: full run
270 + 27 passed, 2 failed (place page one request over its budget; that filter), both fixed, then the specs they touch: 54 passed.

2026-12-22, language sweep ([language](language.md)): Romanian rewritten in plain words across the interface, specs, content and
`Core/Localisation` (about 7,000 texts), English where unclear; no ADR numbers or "build report" in dataset texts; counts say
"UAT-uri". Facts corrected in the examples: where INS counts employees, turnout above 100 %, who a minimum income beneficiary is,
APIA against INS's land fund. Every number compared with the data before: only the transit averages moved (Ploiești's feed is
valid from the build day) and one link's r with them. .NET 2981, web 2899, lint, format, schema, i18n strict. e2e: full, final build: 279 + 27 passed,
2 skipped, 2 failed on the tests themselves (a quoted "places"; `left` read before Playwright's own scroll at a click), fixed and
repeated: 8 of 8 and 7 of 7.

2026-12-22, after it: "top / bottom tenth" reads "top / bottom 10 %" everywhere, with tooltips on the Overview tiles; the counts leave
out values a quarter of the places share (`endOf`), as Stands out does (Sibiu 166 → 59 at the bottom). Two Groups titles no
longer call own revenue money raised alone. .NET 2981, web 2899, e2e of the pages touched: 29 passed.

2026-12-22, last: the knowledge file, Connected data, search by concept and four place themes (ADR-0100). .NET 2981, web 410 files
/ 2898 tests, lint, format, schema, i18n strict. Relations recounted by a separate script, 0 differences; no dataset, place or
link file changed. Seen in a browser: a county, a city and a commune, phone, dark, Romanian (the three later themes in English
only). e2e: full, final code: 279 + 27 passed, 2 skipped, 2 failed on time limits under load (a phone swipe, every Gaps example);
both passed in the full run before and 8 of 8 and 3 of 3 alone. Knowledge step built alone: the next plain build reruns nearly every step once (about 8 minutes).
Not in a data bundle.

2026-12-22, later: eight transport datasets (roads, railways, motorways from 1970, densities, airports, passengers and goods
by mode) and the `tempo-national` kind. .NET 2973 and format pass; every value compared with the INS and Eurostat files by a
separate script, 0 differences; no earlier dataset's values changed. Compare charts with key events seen in a browser (en, ro).
e2e, full desktop suite with all eight: 280 of 282 passed, 2 skipped (by design); timing specs not run. Catalog budget now
measurement ×2 (owner). `./build.sh` passes. Not in a data bundle.

2026-12-22: UI bug hunt, about 100 bugs fixed (scroll rule and Back: ADR-0099; one control rule for Relations and 2D;
same-named places carry their county on every page, `PlaceNames`). Web only: 403 files / 2860 tests, lint, format, i18n
strict, build. e2e, full: 307 of 309 passed, 2 skipped. Seen in a browser: God's Eye, Explore, place, Compare, Analytics,
datasets, embed; phone, dark and Romanian in part. .NET not touched, not run.

2026-12-21, last: bad things red when high (ADR-0097), crime and justice too (ADR-0098): 158 indicators given a direction.
.NET 2974, web 386 files / 2724 tests, lint, format, schema, i18n strict. Published data compared with the version before:
only `direction`, the ranks of rates that got one, and two regional averages by 0.0001 (rounding). Seen in a browser:
Explore, light and dark, 2D correlation. e2e: 307 + 27 passed, 3 failed the same on the code before (Known issues).

2026-12-21, later: vote choice, education level and the links rules (ADR-0096). .NET 2968, web 386 files / 2720 tests, lint,
format, schema, i18n strict; all 187 vote links recomputed by a separate script, 0 differences. **No e2e, no browser.**

2026-12-21: faster refreshes and builds, contract 5 (ADR-0094). `./build-test.sh --full`: .NET 2922, web 383 files / 2702
tests, i18n strict; e2e 309 + 27 passed, 3 skipped, 1 failed on an outdated text, corrected and passing since. Every
published file compared with the version before by separate scripts: 28,908,447 values, 332,262 flags, 3,232 place
files, 2,160,975 ranks, 181,696 trips, 12,859 codes, 0 differences (planted errors were found). Seen in a browser:
place page and its JSON download (en, ro), 2D correlation, Compare, Explore, city transit.

## Known issues

- Relations: the Relations tab loads `relations/RO/lau.json`, 8.0 MB raw / 2.5 MB gzip (3,181 places; nuts3 0.37 MB); the 2D correlation reads its small context file instead; identity shares in links: 76 of the 300 county links outside the vote pairings involve one (small groups marking
  cities, e.g. no religion × electric cars), pushing others out (owner chose a ~10-per-dataset cap on 2026-12-17; not built); the evidence ladder
  is not on 3D; per-inhabitant shuffle uses population by domicile even where a ratio divides by residents; Groups
  examples cannot open the matched view (`gmatch`) yet (flag decided, not built); register ÷ census not published (a rank copy of the absent
  share).
- Build: a change in `Core/` or the pack reruns every step once; a kept step re-hashes every published file (1.3 GB in
  ~0.8 s); a logo a site changes is picked up only with `--force --refresh`; the build report is 0.88 MB
  plus 4.6 MB of per-step issue lists; the 3D tab's
  echarts-gl chunk is ~569 kB gzip (prebuilt bundles, cannot be tree-shaken); a plain build asks no server, so a newer
  ONRC package needs `--changed`. `--changed` was never timed against live sources (a second run is calculated at 55 MB),
  and no build has recorded check dates yet, so the Datasets list shows none.
- Sources (all in the build report; details in module READMEs): TEMPO's pivot can hang (R-01); local budgets
  2015–2023 have no stated licence (O16); 27 old budget UAT names unmatched after 218 spelling aliases (kept in totals); payment names unplaced after 37
  spelling aliases (PNDL 35, PNRR 96 issue lines: names under another county's block, ambiguous or county-only; owner list in the roadmap); turnout above 100 % in 330 UAT
  rows, published as AEP gives them; SEAP places 21–45 % of a year's lei on UATs; POIM multi-county projects not
  spread; 53 declared-check warnings in 21 datasets (source defects, worded so; local-budget totals printed smaller than their parts: 104 cells name the neighbouring column); climate 2023 grid change flagged as a series break; RAN positions
  for 3.5 % of sites; locals 2008 not found (reCAPTCHA); Saligny paid share is per year, not cumulative; ANPM has no
  logo until www.anpm.ro resolves.
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  (calendar to 2080) averaged to 2027-06-18 (`gtfs.calendar-clipped`); Oradea has 14 stops in Hungary.
- Business: MF 2025 still filling; MF 2025 by CAEN leaves 6.5 % of filers in no section (codes that mean two
  sections, flagged `caen_rev3`); closures follow registration codes.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; region boundaries are unions of counties.
- Map and UI: image download CORS notice untested on a real basemap host. Never seen live: the 3D hover card and label (headless picking does not fire),
  overlay size labels; no person's look yet.
- A county's place page still has ~260 stand-out candidates: real extremes among ~2,000 indicators.
- Tourism: 15 ski slopes and 11 resorts unplaced (the source names only an area); SITUR guides are names only, not
  counted; "-" bed places or spaces are no number: 2 UATs (Bilca, Cârna) have no bed-places value (`situr.no_number`).
- e2e: full suite 993 s with the timing specs (target 480 s for the desktop part, 822 s now); `overlay-time.spec.ts:56`
  failed once in 34 runs (the year select closed before the click); with a dozen agents building, place
  pages and timetable specs time out.
- Romanian of the new tabs and unit forms await the native review (O1).
- Hosting: Cloudflare Workers prepared (O8, `Documentation/Hosting.md`), nothing deployed; CPU time and Range on the real
  network unchecked; `E2E_BASE_URL` untested.
