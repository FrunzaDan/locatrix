# Handoff (2026-12-07, wave 21)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine. Wave 21
> is done; see history and the roadmap's open items and "Wave 21" assumptions.

## Where it stopped

- Wave 21 (2026-12-07, ADRs 0068 accepted, 0070 proposed) is done and merged: turnout over 100 % reported (code
  builders declare checks), `checks` for `gtfs-static` and `points`, the neutrality leftovers (`LevelSums`, Wikidata
  skip), Gaps examples (optional `gaps` within v4), `ro-climate-uat` from ANM's grids (PureHDF, MIT); CORINE still 503.
  Summary in `history.md`; choices taken at the recommendation in the roadmap row "Wave 21". Plan and clones deleted.
- **Not committed.** Last commit: `f4f233d` ("data bundle", the owner's). Remote `origin` = the public GitHub repo
  `FrunzaDan/locatrix`; `gh` is signed in.
- The local data is a full build of the merged tree (2026-12-07) and is the bundle `data-2026-12-07T15-38-37Z`
  (5,174 files, 346 MB archive; notes name the `gaps` member, ADR-0070), released on `FrunzaDan/locatrix` on the
  owner's word (2026-12-07); `data-bundle.json` points to it (**not committed**). `data/raw` grew by 7.6 GiB (ANM grids)
  and holds the climate and flood caches.
- Recommended next (owner-led): commit the pointer with the wave; the IGSU flood package (builds warn from 2026-12-26), a host
  (O8); then the roadmap's open items (a sourced turnout cause, the 2023 climate break, CORINE retry).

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
