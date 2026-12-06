# Handoff (2026-12-06, modularity waves)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine. The
> modularity plan (phases 0–8) is done; see history and the roadmap's open items.

## Where it stopped

- The modularity plan (2026-12-06, waves M1–M6, ADRs 0059–0064) is done and merged (contract v4 is live in the local
  data; the pinned bundle is still v3, which the app reads for one release); phase 8 measured and kept the data whole
  (ADR-0064). Summary in `history.md`. Not committed. Old paths in ADRs and history are as they were
  (`Documentation/ADR/README.md` notes this); `ai_docs/modules.md` maps the backend, `web-structure.md` the web app.
  The local data is a full forced v4 build (2026-12-06), so a plain `build` keeps every step.
- Last commit: `391f9c3` ("analytics - extra options", the owner's, 2026-12-06). The modularity plan's changes are in the
  working tree, **not committed**. Remote `origin` = the public GitHub repo `FrunzaDan/locatrix`; `gh` is signed in.
- Wave 19 (2026-12-06) is done and merged (`history.md`, ADR-0058 proposed, ADR-0048 amended): `links` step and
  `links.json`, Analytics tabs Groups and Links found, residual map and paradox check, "Hard questions" examples.
  Assumptions: roadmap row "Wave 19". Plan deleted, clones deleted. Not committed. Next plain `build` reruns every step
  once (`Pipeline/` changed); the real data was rebuilt with `build --only links` only.
- UX wave 2 (2026-12-06) is done and merged, web only (`history.md`; open choices: roadmap O21). Not committed.
- Wave 18 is done and merged (`history.md`; ADR-0057 proposed): cited EU targets, indicator concepts, place-page and
  UI fixes, three TEMPO tables. Its questions were assumed at the recommendation (roadmap rows "Wave 18" and "Wave 18
  open"). The plan file is deleted; the clones in the session scratchpad are not needed.
- The real `public/data` was rebuilt with `build --only` per merge (no full build): it differs from the pinned bundle
  (`data-2026-12-05T06-44-53Z`); a new data version is the owner's (`tools/data/README.md`).
- Recommended next (owner-led): commit, publish the data bundle, the IGSU flood package before 2026-12-26, a host (O8).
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
