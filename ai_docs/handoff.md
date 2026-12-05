# Handoff (2026-12-05, end of the twelfth session)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, this file and ai_docs/status.md, then wait for what I ask. Git is mine. Wave 17 is
> prepared but starts only when I say so.

## Where it stopped

- Last commit: `main` = `origin/main` = `93147cd` ("ui improvements"); the analytics wave and later fixes are in the working tree, uncommitted. Remote:
  the public GitHub repo `FrunzaDan/locatrix` (remote `origin`, created 2026-12-05). `gh` is installed and signed in.
- Wave 16 is done (`Documentation/Roadmap/history.md`).
- After it, the owner asked for a bug hunt and performance audit (3 auditors) and then for its fixes (6 agents): the
  **audit fix wave**, done and **not committed** (`history.md`; `./build-test.sh` green, status "Last verified"). The
  working tree holds its changes plus the owner's earlier uncommitted edits to `ADR/0039-data-bundle.md`,
  `handoff.md` and `status.md`. `public/data` was not rebuilt (a rebuild changes only stamps).
- **UX wave merged** (owner, 2026-12-05, thirteenth session; web only): `Documentation/Roadmap/agent-plan-2026-12-05c.md`
  (Progress has every merge, the gate and the Leave-scene fix), ADR-0056, ADR-0043 amendment. Angular disk cache off.
- **Analytics wave merged** (owner, 2026-12-05; web only, **not committed**): `agent-plan-2026-12-05d.md` (Progress
  has every merge, the gates and the fixes). T: 67 themed correlation examples; C: searchable gallery, stepper,
  moving dots, places far from the line; R: Compare ranks over the years; S: searchable indicator picker on every
  page. Also fixed: overlay switch-off left the layer drawn (`onlyFeaturesChanged`), ranks for the only place of a
  level. e2e now has a `timing` project (one worker, after the rest). `./build-test.sh` green (third run). Shorter
  test runs (owner): looping correlation tests split into parallel parts; `npm run e2e:changed` /
  `./build-test.sh --changed` run only affected browser specs. Still open (owner's call): slimmer place pages
  (~47.5k elements, mostly source chips), one axe pass per page type.
- Wave 17 is **prepared, not launched**: `Documentation/Roadmap/agent-plan-2026-12-05b.md` (ADRs 0054, 0055 proposed;
  what each brief says; shared brief `tools/agents/brief-common.md`). Phase 0 and the clones are not done. Launch it
  only on the owner's go; sessions in between may do other work.
- Published data is out of git (ADR-0039): `src/UI/public/data` is ignored; `data-bundle.json` pins the release
  `data-2026-12-05T06-44-53Z` (307 MB archive, 4,892 files); `build.sh` and `run.sh` fetch it when the folder is
  missing (needs `jq`). After a pipeline run the local data differs from the pinned bundle until a new version is
  packed, released and the pointer bumped (`tools/data/README.md`, "Releasing a data version"). CI should run
  `tools/data/fetch.sh data-bundle.json` before tests (the owner's CI).
- The docs were cut down this session: `history.md` holds every wave, the roadmap only open work and open decisions,
  status only the current state.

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
