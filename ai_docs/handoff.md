# Handoff (2026-12-07, wave 22)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine. Wave 22
> is done; see history and the roadmap's open items and "Wave 22" assumptions.

## Where it stopped

- Wave 22 (2026-12-07, ADR-0070 accepted, ADRs 0071–0072 proposed) is done and merged: build speed (flood and climate
  caches keyed by what they compute, `build --keep`, comment-insensitive code hashes; full build 621 s), a tiered e2e
  gate (`./build-test.sh` = smoke + affected, `--full` before a release), climate 2023 break, check names with the
  county, weighted Gini/CV on the Gaps tab. Summary in `history.md`; choices in the roadmap row "Wave 22". Plan and
  clones deleted.
- **Not committed.** Last commit: `327d5f2` (the owner's, wave 21).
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
  TEMPO-Online". cdep.ro is public information, reusable with credit.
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
- Generated files (`schema/*.json`, `generated/artifacts.ts`) are regenerated after a merge, never hand-merged.
- `cat`/`ls` are aliased (bat/eza): use `command cat`, `command ls`; quote globs in zsh (`--include='*.ts'`).
- e2e fixtures read `src/UI/dist`: `npm run build` before `npm run e2e`.
- Floods rebuild together: `--only ro-flood-zones,ro-flood-zone-share` (one ~15 min analysis).
- Checking tiles independently: the `pmtiles` JS reader and `@mapbox/vector-tile` (npm, BSD-3); running a downloaded
  `pmtiles` binary was refused by the permission classifier.
- Playwright hover polls: `count()` before `textContent()`, and move the pointer between tries.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>` (EUR-Lex answers an empty 202 to fetchers).
