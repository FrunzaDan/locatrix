# Handoff (2026-12-24)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file, ai_docs/status.md and Documentation/Roadmap/roadmap.md. The owner's answers to
> "Ideas for visitors" in the roadmap come first. Git is mine.

## Where it stopped

- **Links that keep the figure and the place, 2026-12-23** (ADR-0118, ADR-0099 amended): built, **not committed**; web only, no
  data changed. Two Romanian texts await the owner (O1): "Pe hartă", "În God's Eye" in the value details.
- **"On this page" (ADR-0119) and counts ↔ map (ADR-0120), 2026-12-23**: built, **not committed**. New content view `count-layers` in
  `content/RO.json` (built locally, not released); no dataset or layer changed. Romanian awaiting the owner (O1): `nav.onThisPage.*`,
  `items.dialog.onMap*`, `valueDetails.which.onMap`, `maps.countedIn.label`, `partial` of the school units.
- **Neighbours card for any figure (ADR-0121), 2026-12-23**: built, **not committed**; web only. Romanian awaiting the owner (O1):
  `placeOverview.neighbours.*`.
- **Links on the sentences of "In short", 2026-12-23**: built, **not committed**; web only, no new texts.
- **Flags that open their explanation (ADR-0122), 2026-12-23**: built, **not committed**; web only. Romanian awaiting the owner (O1):
  `valueDetails.flag.*`, `datasets.datasetDetail.flagsIntro`.
- **The place pointed at, marked in every view (ADR-0123), 2026-12-23**: built, **not committed**; web only, no new texts.
- **Source names once, many folded (ADR-0124), 2026-12-23**: built, **not committed**; web only. Romanian awaiting the owner (O1):
  `sources.chip.all`.
- **A name for each "Compare", 2026-12-23** ([language](language.md)): built, **not committed**; web only. Romanian awaiting the owner (O1):
  "Comparați localități", "În timp", "Hartă împărțită", "Față în față" and the links that use them.
- **Questions that lead into the Analytics tabs (ADR-0125), 2026-12-23**: built, **not committed**; web only. Romanian awaiting the
  owner (O1): `analyticsTabs.questions.*`.
- **Stand-outs by category (ADR-0126), 2026-12-24**: built, **not committed**; web only. Romanian awaiting the owner (O1):
  `placeTabs.standOut.shownOf` ("3 din 58"). Assumed: 3 values first, up to 5 whole, rates before totals among equals.
- **One "Pe scurt" on a place's Overview, 2026-12-24**: built, **not committed**; one Romanian heading. Awaiting the owner (O1):
  `placeOverview.glance.heading` ("Date generale").
- **Each population once, the headline tiles gone (ADR-0127), 2026-12-24**: built, **not committed**. New content view `key-values` in
  `content/RO.json` (births and people aged 65+ on the Demographics card and Side by side; built locally, not released). Romanian awaiting the owner
  (O1): `placeOverview.population.*`, `placeOverview.stats.heading` ("Câte date sunt"), `placeOverview.card.how`.
- **"Getting there", 2026-12-23** (ADRs 0114–0117): done and tested, not released; the data is built locally. The owner's
  decisions are taken (roadmap); the other choices marked **assumed** in the four ADRs stand until overturned. The Romanian of the new texts
  awaits the owner (O1).
- **Icons, trains on tracks, stations, compare maps and stories, 2026-12-23** (ADRs 0109–0113): committed in `6e2a12d3`; their
  data is built locally (timetable `20261223-895598f8` with `passes`, its tracks, `ro-rail-traffic`, city shapes in all 29 feeds,
  the icons of the CESTRIN layers). Not released: the pinned bundle is still 2026-12-22, so a fresh clone lacks this data.
- **Nine ideas for visitors, 2026-12-23:** done and tested, committed, unreleased. The owner reads the Romanian (494 texts and the
  printed sentences of 34 places) in `../locatrix-wave-paused-2026-12-22/reports/`; delete that folder after that.
- Relations wave: **no browser look** (first thing to do: the Relations tab and the 2D ladder on UATs,
  light/dark/phone/ro). Its owner items were decided 2026-12-17 (roadmap). Assumed choices: roadmap rows
  "Wave F", "Wave F2", "Wave F3", "Leftovers", "Leftovers 2"; state and issues in [status](status.md).
- Links found reworked 2026-12-21 after the owner's review of 57 links (ADR-0096): turnout never tested, vote choice
  against age, education, income and jobs, identity only; new vote and education datasets. In the data
  release of 2026-12-22. The Romanian of the new texts awaits the owner (O1).
- Bad things are red when high, totals too (ADR-0097), crime and justice also (ADR-0098), 2026-12-21: in the data release of
  2026-12-22. The Romanian of the new texts awaits the owner (O1).
- Efficiency work done 2026-12-21: faster refreshes and builds, contract 5 (ADR-0094), a new data bundle. Every value was
  compared with the version before by separate scripts. The Romanian of its new texts awaits the owner (O1). Next: the
  roadmap's "Efficiency" line; the readers of contract 4 go after one release.
- The pinned bundle is in `data-bundle.json`; a new release only on the owner's word.
- Owner decisions of 2026-12-17 are in the roadmap ("Owner decisions taken"); the work they create is the roadmap's
  "From the owner's decisions" line. Still open: a host (O8, later), NASA's licence page, ADRs 0052, 0053, 0069;
  placing 15 ski slopes and 11 resorts needs an outside gazetteer. The IGSU flood expiry is set aside by the owner.

## Owner rules (standing; newest decisions win)

- Git and CI are the owner's: never commit, push or add CI files unless asked. No AI attribution in commit messages.
- A wave starts only on the owner's go. Inside a started wave, owner questions are taken at the recommendation and
  marked "assumed" (O19). Waves usually skip e2e: gate with `--skip-e2e` and say no browser check was made.
- Never invented numbers; every value cited; source problems reported in the build report, never dropped.
- Take all public data (every year and column; OGL-ROU-1.0 is fine); never ask publishers; when both options are
  cheap, publish both. Blank-licence sources are used with "licence not stated" recorded (O16).
- Locatrix is free and non-commercial for now: non-commercial-only sources are allowed with their terms recorded.
  Check every new dependency's and source's licence.
- INS (TEMPO, census) is public, used unaltered, commercial use allowed: "Source: INS (www.insse.ro), TEMPO-Online".
  cdep.ro is public information, reusable with credit. Romanian public-institution data is free to use with the
  source given and the data unaltered (Research 06).
- People: only MPs (name, party, group, official link, counters) and presidential candidates (vote results only,
  ADR-0096) are named. Nobody's age, birth date, address,
  photo or CV. A party name containing a person's name is shown by its abbreviation.
- Identity × justice and justice × civic are never combined (ADR-0048). Hard questions stay ask-and-point.
- Sensitive public aggregates are shown: no rank; identity and civic no direction, violet; crime and justice red when high (ADR-0098); no suppression of tiny counts;
  justice stages never mixed; never laid over the mayor's party; exams with < 10 candidates withheld.
- Colours say better or worse against a cited reference (red only for worse); no direction: green above, yellow
  below; grey = no data; a rule in force only later is amber, never red.
- Live data: browser-direct only, no key in the browser; the rest waits for a proxy (M2).
- Published data is a bundle outside git (ADR-0039); only `/embed/*` may be framed.
- No hard-coded country in the web app; .NET 10 only, no Python in the product.
- Many agents per wave in APFS clones ([agent-waves](agent-waves.md)): Sonnet for well-specified work, Opus for
  pipeline and cross-cutting.
- Romanian: "loc" for place, "localitate" for a town, "județ" for a county; "God's Eye" untranslated; the owner
  reviews it before release (O1).
- Decided 2026-12-17: ratios carry only the flags their spec names (O2); OSM sums above UAT are a "lower bound" (O3);
  no guessing of unplaceable names or of 2025 CAEN codes whose two readings disagree; a source value that is visibly
  the wrong column is withheld and reported, not published; plain builds stay offline; cited targets stay where
  their law or plan sets them, also shown on regions for context (26 m² green space, R&D 3 %).

## Worth knowing

- Before merging a clone: `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`. Generated files are regenerated
  after a merge, never hand-merged.
- `data/raw` holds the ANM grids (7.6 GiB), the flood and climate caches and ~10 GB of business sources; ONRC
  history reductions are cached in `_computed/ro-onrc-history-*`.
- Checking tiles independently: the `pmtiles` JS reader and `@mapbox/vector-tile` (npm); running a downloaded
  `pmtiles` binary is refused by the permission classifier.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>` (EUR-Lex answers fetchers with an empty 202).
