# Handoff (2026-12-09, wave 24)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine. Wave 24
> (the business sector: ONRC, MF statements, closures, examples) is done and not committed; see history and the
> roadmap row "Done: wave 24".

## Where it stopped

- Wave 24 (2026-12-09; ADR-0077 proposed; DPIA Research 13; owner's go, e2e skipped) is done and merged, **not
  committed**: T (INS/Eurostat business tables), R (`Onrc` module: registrations, states, age, foreign parent), F
  (`Mf` module: statements 2008–2025 placed by ANAF seats), H (closures and register stock from 14 yearly ONRC
  snapshots), W (link family `firms`, 12 examples, 2 gaps examples, a tile, scene `where-firms-are-born`, 3 checks).
  Main session: `RawStore` refuses short bodies (owner asked), `StripForms` empty-name fix, docs
  ([business-registers](business-registers.md)). Final full build 0 failed; `./build-test.sh --skip-e2e` passed
  (.NET 2229, web 1776). **Not opened in a browser, no e2e.** Assumed choices in the roadmap row "Wave 24" and "Done:
  wave 24" (no threshold; closures by registration code; seat ≠ activity; MF survivor bias before ~2015; MF 2025
  still filling). Plan and clones deleted.
- Recommended next: commit wave 24; `./run.sh` and look at Explore/God's Eye with the `ro-onrc-*` and `ro-mf-*`
  datasets, the scene and the economy examples; `./build-test.sh` (smoke + affected) or `--full` before a release;
  review Research 13 (the DPIA) and ADR-0077; the local data is newer than the pinned bundle (release on your word).

- Credits (owner, 2026-12-08, after an INS statistician's call, Research 06): `aep-prezenta`,
  `mdlpa-local-budgets-site`, `gtfs-tpbi` add "public information, reusable with credit (Law 179/2022)"; 27 datasets
  and `transit` rebuilt. The full `./build-test.sh` then: 13 of 270 God's Eye e2e failed (stale selectors from waves
  A–C: `.layers` matches 2 elements, the live timeline's "7 d" radio). Fixed in the specs of `d0b4970` and `6e1f4ed`:
  a full e2e run after `6e1f4ed` had 268 passed and 1 failed (`dark-mode` place-page axe timeout under load; passes
  alone), timing 27 passed.
- Wave 23 (2026-12-08; ADR-0076 proposed; owner's go, e2e skipped) is done and merged: CESTRIN road programme
  (overlay, km per place, density, scene `roads-being-built`), CESTRIN roadside points (4 overlays, 2020), SITUR
  registers (7 datasets, counts only) and an INS–SITUR two-source check. Gate `--skip-e2e` passed (.NET 2082); **not
  opened in a browser**. Assumed choices in the roadmap ("Done: wave 23"). Plan and clones deleted. Committed (`6e1f4ed`).
- Wave B (2026-12-07, after wave A; ADR-0074 proposed; owner: "B, then C", smooth follow, skip e2e, all 28 feeds)
  is done and merged: timeline bar, event feed, scheduled city transit (pipeline step `transit`, `transit/RO/`), train
  and city vehicle card with Follow (`ai_docs/gods-eye-time.md`). Gate `--skip-e2e` passed; **not opened in a browser,
  no e2e** (several e2e locators were moved to the timeline bar without running). Owner answered 2026-12-08: the metro
  is interpolated (transit rebuilt). Committed.
- Wave C (2026-12-08; ADR-0075 proposed; chained after B) is done and merged: draw an area → report (`area=`), measure,
  watch list (`pins=`), fixed-grammar questions in the command box, overlay feature search from `search/RO/features.json`
  (pipeline step `search-index`), research note 12 on keyless live sources (`ai_docs/gods-eye-analyst.md`). Gate
  `--skip-e2e` passed; **not opened in a browser, no e2e**. Owner questions in the roadmap row "Wave C". Committed.
- Recommended next: `./run.sh` and look at God's Eye (timeline, transit, follow, draw, pins, questions), then
  `./build-test.sh --full` (several e2e locators moved to the timeline bar); no owner questions open from waves B and C.
- Wave A (2026-12-07, after wave 22; ADR-0073 proposed; UI only) is done and merged: God's Eye counts in view, view
  summary, grouped layer rows, status strip, command box and keys, coordinates in the search, nearby from a point
  (`ai_docs/gods-eye-console.md`). Gate `./build-test.sh --skip-e2e` (owner: no e2e) passed; **not opened in a browser
  and no e2e run**: run `./run.sh` and look, then `./build-test.sh` (smoke + affected) when convenient. Committed.
- Wave 22 (2026-12-07, ADR-0070 accepted, ADRs 0071–0072 proposed) is done and merged: build speed (flood and climate
  caches keyed by what they compute, `build --keep`, comment-insensitive code hashes; full build 621 s), a tiered e2e
  gate (`./build-test.sh` = smoke + affected, `--full` before a release), climate 2023 break, check names with the
  county, weighted Gini/CV on the Gaps tab. Summary in `history.md`; choices in the roadmap row "Wave 22". Plan and
  clones deleted.
- Committed by the owner up to `dee2024` (e2e quick fix after wave 23); wave 24 is uncommitted.
- The local data is a full build of the wave 22 tree, newer than the pinned bundle `data-2026-12-07T15-38-37Z`
  (released after wave 21; `data-bundle.json` points to it, committed): it adds the climate 2023 flag and notes. A
  release only on the owner's word (`./build-test.sh --full` passed on it). `data/raw` holds the ANM grids (7.6 GiB)
  and the flood and climate caches under their new keys.
- Working faster: `./build-test.sh` (smoke + affected, minutes) while working, `--full` before a release;
  `build --keep ro-flood-zones,…` to skip steps locally; `build --dry-run` shows what would run and why.
- Recommended next (owner-led): accept ADR-0071/0072 or overturn; the IGSU flood package (builds warn from
  2026-12-26; unchanged on 2026-12-07), a host (O8); then the roadmap's open items.

## Owner rules (standing; newest decisions win)

- Git and CI are the owner's: never commit, push or add CI files unless the owner asks for that commit or push
  (they did once, 2026-12-05, for `f2da0e2`). No AI attribution in commit messages (owner, 2026-12-05).
- A wave starts only on the owner's go. Inside a wave the owner started, owner questions are taken at the
  recommendation and marked "assumed" (O19); the owner may overturn any.
- Never invented numbers; every value cited; source problems reported in the build report, never dropped.
- Take all public data (every year and column; OGL-ROU-1.0 is fine); never ask publishers; when both options are
  cheap, publish both. Blank-licence sources are used with "licence not stated" recorded (O16).
- Locatrix is free and non-commercial for now (the owner will say when that changes): non-commercial-only sources are
  allowed with their terms recorded. Check every new dependency's and source's licence.
- INS (TEMPO, census) is public data, used unaltered, commercial use allowed: "Source: INS (www.insse.ro),
  TEMPO-Online". cdep.ro is public information, reusable with credit. An INS statistician confirmed this by phone
  (2026-12-08). She also said other Romanian public-institution data is public and free to use with the source given and
  the data unaltered (Research 06).
- People: only MPs are named (name, party, group, official link, official counters). Nobody's age, birth date,
  address, photo or CV. A party name that contains a person's name is shown by its abbreviation.
- Identity × justice and justice × civic are never combined (ADR-0048 amendment, 2026-12-06). "Hard questions" stay
  ask-and-point: pointed titles, results only from computed readings and chips.
- Sensitive public data is shown (aggregates): no direction, no rank, neutral colours; no suppression of tiny counts;
  justice stages never mixed or summed; never laid over the mayor's party; exams with < 10 candidates withheld.
- Colours say better or worse against a cited reference (red only for worse); without a direction green above, yellow
  below; grey = no data; a rule in force only from 2030 is amber, never red.
- Live data: USGS earthquakes browser-direct only, no key in the browser; the rest waits for a proxy (M2).
- Published data is a bundle outside git (ADR-0039, 2026-12-05); `build-inputs.json` ships in `dist/`; only
  `/embed/*` may be framed.
- No hard-coded country in the web app; .NET 10 only, no Python in the product.
- Many agents per wave, in APFS clones (Sonnet for well-specified work, Opus for pipeline and cross-cutting).
- Romanian: "place" = "loc", "localitate" for a town, "județ" for a county; "God's Eye" untranslated; native review
  before release (O1).

## Worth knowing

- Before merging a clone, copy its downloads: `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`.
- `data/raw` now holds ~10 GB of business sources (14 ONRC snapshots 8.1 GB, ANAF 1.2 GB, MF 1.3 GB); the ONRC history
  reductions are cached in `_computed/ro-onrc-history-*` (58 MB), so a rebuild reads only a new snapshot.
- Generated files (`schema/*.json`, `generated/artifacts.ts`) are regenerated after a merge, never hand-merged.
- `cat`/`ls` are aliased (bat/eza): use `command cat`, `command ls`; quote globs in zsh (`--include='*.ts'`).
- e2e fixtures read `src/UI/dist`: `npm run build` before `npm run e2e`.
- Floods rebuild together: `--only ro-flood-zones,ro-flood-zone-share` (one ~15 min analysis).
- Checking tiles independently: the `pmtiles` JS reader and `@mapbox/vector-tile` (npm, BSD-3); running a downloaded
  `pmtiles` binary was refused by the permission classifier.
- Playwright hover polls: `count()` before `textContent()`, and move the pointer between tries.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>` (EUR-Lex answers an empty 202 to fetchers).
