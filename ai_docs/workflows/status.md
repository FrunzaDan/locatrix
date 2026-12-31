# Status and known issues

Read when: you want the current state, or something looks broken and may be known.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

Current state only. Next work and owner decisions: `Documentation/Roadmap/roadmap.md`. No wave is running. Test results of finished work are in git, not here.

## Snapshot

- God's Eye shows one card at a time through `GodsEyeCards` (a new card registers there); a card follows a vehicle through
  `GodsEyeFollow.followFrom`, which gives the clock and the switch back.
- Pipeline: .NET 10 modules ([modules](../pipeline/modules.md)), spec files ([spec-kinds](../pipeline/spec-kinds.md)), kept steps by
  fingerprint (370 steps now). Last measured full build (2026-12-29): 387 of 392 steps ran, 0 failed, 823 s (peak RSS 2.0 GB on 2026-12-21); a no-change plain build keeps 297 steps (geography and
  catalog texts always run).
- Data (`src/UI/public/data`, 1.7 GB in 11,596 files, contract 5 (ADR-0094); the pin is `data-bundle.json`: the release of 2026-12-31, ADRs 0144-0147; the local data is the same): 332 datasets,
  2,944 indicators, 40 overlays, 120 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, relations (ADR-0090), the knowledge file ([knowledge](../pipeline/knowledge.md): 188 concepts, 1,554 relations, 5 themes), twins, checks, content and examples, MPs, rail timetables, 29 city GTFS feeds, a station-to-place index, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Check a claim, Explore, God's Eye, Datasets, category pages, place pages ("Understand this place"), Find,
  Compare places (up to three), Analytics (Over time, correlation 2D/3D with computed axes and the evidence ladder, Groups, Distance, Links found, Gaps, Clusters,
  Stand-outs, Relations), About, Data
  operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.
- The data of 2026-12-29 passed the .NET and Angular tests and every browser spec (three only on a rerun).

## Known issues

- Browser tests that fail now and then, not because of your change: `place-sheet.spec.ts:65` (4 of 10), `place-stand-outs.spec.ts:46` (1 of 10); on a busy machine
  `timetable.spec.ts:165` (the map doesn't start in 15 s) and `evidence.spec.ts` "weighs 3,181 places in time" (limit 40 ms).
- VS Code's Playwright server can hold `src/UI/dist`, so a build or e2e run refuses to start: build on a copy of `src/UI`, or close that server.
- **Due in January 2027:** a new data package. Buzău, Odorheiu Secuiesc and Sinaia are left out since 2026-12-31 (calendar ended); others that end 2026-12-31 leave the next build.
- Never tried: a screen reader, a real phone. Never seen in a browser: the "time may be wrong" sentence on a followed vehicle's card (unit-tested), the Relations tab and the
  2D ladder on UATs.
- City stops: trips with a single stop (Zalău, Bistrița, Dej, Oradea) are left out; the build report says so, the card does not. After the railway
  timetable's last day (2027-12-11) following a later city departure stops the clock at that day. Bucharest's feed is named in English on Romanian pages.
- 139 of 1,788 train times rest on a station whose position is doubtful (flag `station_place_doubtful`); a municipality that may have lost its
  station to a neighbour has no mark.
- Relations: the Relations tab loads `relations/RO/lau.json`, 8.0 MB raw / 2.5 MB gzip (3,181 places; nuts3 0.37 MB); the 2D correlation reads its small context file instead; the evidence ladder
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
  logo until www.anpm.ro resolves, AFIR none (its site answers 403).
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  (calendar to 2080) averaged to 2027-06-18 (`gtfs.calendar-clipped`); Oradea has 14 stops in Hungary.
- The place files take 1,130 MB; the build warns at 1,536 MB (`places.size`, ADR-0133).
- Withheld since ADR-0145: own and total revenue 2022 of Dolj's communes, the county and the country; registered land above 200 % of a municipality and the totals it moves (Romania always);
  domestic violence 2025 of Nord-Vest; emergency interventions of Brașov and Brăila 2024, Caraș-Severin and Călărași 2021-2022; household gas of Tulcea town from 2022.
- Not withheld, looks wrong: Eurostat's median age 2017 in regions and counties (`check.between`). INS moves all employees of some counties by one percentage: no examples on change by municipality.
- Relations: "keeps its link" uses one threshold for 42 counties and 3,181 municipalities. Gaps opens on GDP, so the note says the view is not exactly the example.
- Withheld values (ADR-0133): life expectancy in Vâlcea 2011-2025; shares of people with water and sewers above 100 % in seven counties; minimum income 2025 in Brăila, its
  region and the country (looks swapped with the family benefit); children in placement 2022 in 22 counties and the country.
- Hârlău's wastewater investment (71.2 million EUR) looks high; published as Romania reported it.
- Energy (ADR-0132): no NOx and dust of 2025 for Timișoara, Timiș and the country (two impossible values withheld); no prosumers (ANRE answers 403).
- Councils (ADR-0131): no seats of Bucharest's General Council for 2024, so no national total; 3.6 % of the associations are on no UAT.
- Deaths in Vâlcea 2011–2024 are flagged as too few in six datasets (ADR-0130). Sud-Vest Oltenia's totals and Eurostat's life expectancy of
  that region include them without a flag; ranks still use the flagged values. The cause is not known.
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
- Noise (ADR-0141): only main roads outside cities, five railway stretches and Otopeni; the ministry's table of road areas disagrees with its map (README of MmapNoise).
- Flood zones by likelihood (ADR-0143): the rain floods of Timișoara, Ploiești and Constanța lack shapes the server cannot give; tiles are 11.3 MB (guideline 10).
- Mining: a perimeter's card names its first two substances; three of 329 have more.
- Romanian of the texts of ADRs 0140-0143, the new tabs and unit forms await the native review (O1).
- Hosting: Cloudflare Workers prepared (O8, `Documentation/Hosting.md`), nothing deployed; CPU time and Range on the real
  network unchecked; `E2E_BASE_URL` untested.
