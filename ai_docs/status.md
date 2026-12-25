# Status (2026-12-24)

Current state only. Next and owner decisions: `Documentation/Roadmap/roadmap.md`. No wave is running.

## Snapshot

- God's Eye shows one card at a time through `GodsEyeCards` (a new card registers there); a card follows a vehicle through
  `GodsEyeFollow.followFrom`, which gives the clock and the switch back.
- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint (321 steps now). Last measured full build (every step, 2026-12-23): 315 steps, 0 failed, 427 s (peak RSS 2.0 GB on 2026-12-21); a no-change plain build keeps 297 steps (geography and
  catalog texts always run).
- Data (`src/UI/public/data`, 1.5 GB in 10,786 files, contract 5 (ADR-0094); the pin is `data-bundle.json`: the release of 2026-12-22; the local data is newer, see below): 268 datasets,
  2,468 indicators, 30 overlays, 101 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, relations (ADR-0090), the knowledge file ([knowledge](knowledge.md): 149 concepts, 1,674 relations, 4 themes), twins, checks, content and examples, MPs, rail timetables, 29 city GTFS feeds, a station-to-place index, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Check a claim, Explore, God's Eye, Datasets, category pages, place pages ("Understand this place"), Find,
  Compare places (up to three), Analytics (Over time, correlation 2D/3D with computed axes and the evidence ladder, Groups, Links found, Gaps, Clusters,
  Stand-outs, Relations), About, Data
  operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.

## Last verified

2026-12-25, Back pressed while Analytics or Explore is still loading leaves the page (`shared/url/leaving-page.ts`, shared with God's Eye), not
committed, not released; web only. The page's own write to the address cancelled Back and replaced the entry before it. New unit tests fail without the
guard. Web 3,695 (1 skipped), lint, format, production build (on a copy). `analytics-questions.spec.ts` 20 times each: 80 of 80 (its first test failed
2 of 5 before). Full e2e: 472 passed, 2 skipped, 0 failed; it includes the contracted money below.

2026-12-24, money contracted from EU and national sources, per place and per inhabitant (`eu_projects_contracted`, `eu_contracted_per_inhabitant`), not
committed, not released; data rebuilt locally. Compared with the build before: no published value changed, only additions. Contracted is never below the EU
funds; the 42 counties add up to the national value. .NET 3,201, web 3,688 (1 skipped), lint, format, schema, production build (on a copy). Full e2e while
another project's tests filled the machine: 447 passed, 17 failed, 1 skipped, 9 not run; those 26 again with two workers: 24 passed, 1 skipped, 1 failed.
That one, `analytics-questions.spec.ts:18`, was the Back problem fixed above. Seen: both datasets, a municipality and a county, in both languages.

2026-12-24, every text read in both languages (ADR-0128), notes on single places and codes as words (ADR-0129), what "EU contracted" and "EU paid"
count, committed in `747dc491`, not released; data rebuilt locally. Compared with the build before: no published value of a dataset changed, only flags, names, texts and
report lines; two correlations with pensions now start in 2011. .NET 3,200, web 3,688 (1 skipped), lint, format, i18n, schema, production build (on a copy).
Full e2e on the final code: 471 passed, 2 skipped, 1 failed (`timetable.spec.ts:165`, the map did not start in 15 s; alone 10 of 10 passed). Two tests fail now
and then, before these changes too: `place-sheet.spec.ts:65`, `place-stand-outs.spec.ts:46`. Not tried: a screen reader, a real phone.

2026-12-24, each population once and whom it counts, births and people aged 65+ on the Demographics card and Side by side (ADR-0127), committed in `143aa750`,
not released: new content view `key-values` (content rebuilt locally, no issue reported); the headline tiles are gone from the place page. .NET 3,189, web 3,681
(1 skipped), lint, format, i18n, production build (on a copy). Full e2e on the final code: 472 passed, 2 skipped, 0 failed. Seen: desktop in English,
dark phone size in Romanian. Not tried: a screen reader, a real phone. Not reviewed by a second reader.

2026-12-24, one "Pe scurt" on a place's Overview, committed in `143aa750`, not released: the Romanian heading of "At a glance" is now "Date generale"; "In short" stays
"Pe scurt", and so does the dataset page's only such heading. New e2e test: no two sections share a name (failed in Romanian on the old build). Web 3,677 (1 skipped),
lint, format, i18n, production build (on a copy). E2e: the 33 spec files that open the Romanian site or a place page, 139 passed; not the full suite.
Seen: the section list in Romanian, desktop and dark phone size.

2026-12-24, a place's stand-outs by category (ADR-0126), committed in `143aa750`, not released: web only, no data changed. Vaslui 846 → 152 links, Bucharest
3,118 → 184; the counts by category still add up to every value (266, 998). Web 3,677 (1 skipped), lint, format, i18n, production build (on a copy, as below).
Full e2e: 462 passed, 2 skipped, 0 failed; the run before had 1 failure, the audit helper waiting for an animation that had ended (`e2e/axe.ts`, fixed).
Seen: desktop, dark phone size in Romanian. Not tried: a screen reader, a real phone. Not reviewed by a second reader.

2026-12-23, linking the pages better (ADRs 0118–0125, ADR-0099 amended), committed in `143aa750`, not released: links that keep the figure and the place, Back,
"On this page", counts ↔ map, the neighbours card for any figure, links on "In short", flags that explain themselves, one pointed place in every view,
folded sources, a name for each "Compare", questions that lead into Analytics. No dataset or layer changed; new content view `count-layers`.
.NET 3,189 (3,188, then the one file over its length limit fixed and run again), web 3,673 (1 skipped; after the last scroll fix only the shell's 97), lint, format, i18n,
production build (on a copy: VS Code's Playwright server held `dist`, so `src/UI/dist` is still old: run `./build.sh`). Full e2e on the final code: 460 passed, 2 skipped, 0 failed.
The full runs found three real faults, fixed: a jump during a smooth scroll landed off (`shared/ui/jump.ts`), its check undid a scroll on the site's first page,
and value links on Side by side were under 24 px. The rule for the Analytics links against every published figure at county and UAT level (3,487): no link to Relations that it
refuses. Seen: desktop, phone size, dark, Romanian. Not tried: a screen reader, a real phone. Not reviewed by a second reader.

2026-12-23, "Getting there" (ADRs 0114–0117), not released: train time to the capital and the county seat ([rail-travel-time](rail-travel-time.md)),
trips between two stations and a station's day ([gods-eye-trips](gods-eye-trips.md)), city stops ([gods-eye-city-stops](gods-eye-city-stops.md)), the
layer finder ([gods-eye-layer-finder](gods-eye-layer-finder.md)). Scheduled times only. The 1,788 train times recomputed by separate code, 0 differences;
21 pairs of places over 260 weekdays give the same in the planner and the indicator; 21,368 city departures against the raw feeds, 0 differences.
No earlier dataset or overlay changed, `links.json` has the same links, place files differ by the new dataset only. .NET 3,177, web 3,604 (1 skipped), lint,
format, schema, i18n, production build (on a copy: VS Code's Playwright server held `dist`, so `src/UI/dist` is still old: run `./build.sh`).
Full e2e: 407 passed, 1 skipped, 1 failed: the download limit of God's Eye with the trains on (6.27 MB of data, 1.9 MB of it the railway tracks of
ADR-0110). The owner raised it (8.11 MB, by the file's own rule); all 15 budget tests pass since. The full suite was not run again.
Reviewed by an agent who wrote none of it: 18 findings, fixed. Seen in a browser: desktop, phone, dark, Romanian. Not seen there: the "time may be
wrong" sentence on a followed vehicle's card (unit-tested). Not tried: a screen reader, a real phone.

2026-12-23, the air at the nearest station (ADR-0108), not released: tested and reviewed. The review found stations registered again under a new
code counted as closed (seven, 11 yearly means added); distances and limits are now compared as written. 513 station-year means against a separate
reading of ANPM's files before that, 0 differences; datasets identical. .NET 3,064, web 3,212, lint, format, schema, i18n, production build; e2e only what
this touches: 41 passed (`place-air`, `overlay-time`, `period-player`, childhood, train, here, dark mode). The full e2e suite was not run since the schools.
Drop-downs: a select opened again while its list still closes swallowed the click, or opened invisible with a key; fixed in `styles.scss`.

2026-12-23, the ministry's schools on the map (ADR-0107), not released: three layers; datasets and the 26 earlier layers identical; 19,799 points
recounted from the raw files. .NET 3,050, web 3,191 of 3,192, lint, format, i18n, production build; full e2e 374 passed, 2 skipped, 1 failed. Both
failures pass alone: `evidence.spec.ts` "weighs 3,181 places in time" (56 ms, limit 40: the second time on this computer), and `overlay-time.spec.ts`
"opens an otime link…" (the closing list of years swallowed the click; fixed, see above).

2026-12-23, nine ideas for visitors (ADR-0104, 0105, 0106), not released: What is here, budget, generations, childhood climate, train
to work, people bars, near where I work, the printed one-page summary, Check a claim; distances from where people live; no change across
a break in a series, computed rates included. 38,297,191 figures compared with the data before the wave: 8 values moved (weekday
transit averages, which depend on the build day); other differences are flags only. .NET 3,033 (then only content texts changed: content
tests 62), web 3,187, lint, format, i18n. Full e2e on a production build of the final code: 367 passed, 2 skipped, 1 failed (it expected
the old copied text of a claim); corrected, that file passes. Reviewed on screen by two agents who wrote none of it, findings fixed; the
last fixes seen on a phone, dark, in Romanian. Not tried: a screen reader, a real phone. `src/UI/dist` is still the old build (VS Code's
Playwright server held it): run `./build.sh`.
Run again the same day, nothing changed: .NET, web, lint, format, i18n, build pass; full e2e 367 passed, 2 skipped, 1 failed:
`place-page.spec.ts` "a county shows…" stood still for 6 minutes in the wait for animations (`e2e/axe.ts`). It passes alone
(twice, 45 s) and beside three others (1 min); **cause not found**, so look at its trace first if it comes back.
Then the owner's four answers (2026-12-23): ADRs 0105 and 0106 accepted, Check a claim in the sidebar, "In short" on the Overview, train
limits kept. Web 3,189, lint, format, i18n, production build; full e2e 370 passed, 2 skipped, 0 failed. Seen on a phone, dark, Romanian.

2026-12-22, the people behind each percentage (ADR-0103), not released yet: a share, rate or median of fewer than 20 people, pupils,
births or firms is flagged, shown with its counts ("3 of 11 candidates") and three years together, and never ranked or judged. Values of
all 267 datasets identical to the build before; counts give back the published share in 137,962 of 137,962 cases; every flag, rank and
stand-out recomputed by a separate script, 0 differences. .NET 3001, web 2932, lint, format, i18n strict; e2e: only the specs of this
part and the themes (5 passed); **the full e2e suite was not run**. Seen in a browser: phone, dark, Romanian.

2026-12-22, figures known to be wrong withheld (ADR-0102), not released yet: pharmacy distances and the Saligny paid share
withdrawn; no hospital distance where it could be over 1 km too long (509 UATs, 13 counties); budget totals below their
own lines withheld; Saligny counts the part paid of a request (2026: 5.13 instead of 6.53 billion lei); a place page prints
the open tab only. Every value compared with the release: 253 datasets identical, the other 14 changed only as intended.
.NET 2993, web 2914; e2e 308 passed, 2 skipped, 2 failed (an old print test, a slow helper), both fixed and passing with
every spec that uses the helper. The e2e ran on a copy of `src/UI`: VS Code's Playwright server held `dist`.

2026-12-22, data release `data-2026-12-22T16-27-14Z` (owner's word), pinned in `data-bundle.json`; the downloaded copy is identical. Plain build of 315 steps, 0 errors, only timestamps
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

2026-12-22, later: eight transport datasets (roads, railways, motorways from 1970, densities, airports, passengers and goods
by mode) and the `tempo-national` kind. .NET 2973 and format pass; every value compared with the INS and Eurostat files by a
separate script, 0 differences; no earlier dataset's values changed. Compare charts with key events seen in a browser (en, ro).
e2e, full desktop suite with all eight: 280 of 282 passed, 2 skipped (by design); timing specs not run. Catalog budget now
measurement ×2 (owner). `./build.sh` passes.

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

- City stops: trips with a single stop (Zalău, Bistrița, Dej, Oradea) are left out; the build report says so, the card does not. After the railway
  timetable's last day (2027-12-11) following a later city departure stops the clock at that day. Bucharest's feed is named in English on Romanian pages.
- 139 of 1,788 train times rest on a station whose position is doubtful (flag `station_place_doubtful`); a municipality that may have lost its
  station to a neighbour has no mark.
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
  spread; 53 declared-check warnings in 21 datasets (source defects, worded so); climate 2023 grid change flagged as a series break; RAN positions
  for 3.5 % of sites; locals 2008 not found (reCAPTCHA); ANPM has no
  logo until www.anpm.ro resolves.
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  (calendar to 2080) averaged to 2027-06-18 (`gtfs.calendar-clipped`); Oradea has 14 stops in Hungary.
- Business: MF 2025 still filling; MF 2025 by CAEN leaves 6.5 % of filers in no section (codes that mean two
  sections, flagged `caen_rev3`); closures follow registration codes.
- Map icons (ADR-0109): on tiled or sized layers (never grouped), where points overlap, the icon drawn can be the lower point's.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; region boundaries are unions of counties.
- Map and UI: image download CORS notice untested on a real basemap host. Never seen live: the 3D hover card and label (headless picking does not fire),
  overlay size labels; no person's look yet.
- A county's place page still has ~260 stand-out candidates: real extremes among ~2,000 indicators.
- Tourism: 15 ski slopes and 11 resorts unplaced (the source names only an area); SITUR guides are names only, not
  counted; "-" bed places or spaces are no number: 2 UATs (Bilca, Cârna) have no bed-places value (`situr.no_number`).
- e2e: full suite 993 s with the timing specs (target 480 s for the desktop part, 822 s now); with a dozen agents building, place
  pages and timetable specs time out.
- Romanian of the new tabs and unit forms await the native review (O1).
- Hosting: Cloudflare Workers prepared (O8, `Documentation/Hosting.md`), nothing deployed; CPU time and Range on the real
  network unchecked; `E2E_BASE_URL` untested.
