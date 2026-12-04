# Agent plan, 2026-12-04 (wave 11a: faster development)

Asked by the owner during wave 10: "plan something to make development faster". It runs after wave 10 is merged and
green, before wave 11's features. Nothing here changes what the app shows.

## Where the time goes (measured this session)

| What | Time | Notes |
|---|---|---|
| Full pipeline build | 18 min (wave 9) | The flood-zone analysis is **11 min** of it (08:35 → 08:46), recomputed on every full build from an unchanged 2026 IGSU file |
| `build --only <one dataset>` | dataset + **75 s** | Since wave 10 the place files are a dependent of every dataset: each run re-reads all 13.5 M values and rewrites 3,232 files |
| `./build-test.sh` | ~5 min | e2e 2.2 min, `npm ci` + both builds ~1 min, .NET tests 12 s (before the 449 MB of place files joined the published-file schema test), web tests 3.6 s |
| Agents waiting for locks | up to **19 min** per wait | One lock covered `npm run build`, the full web suite *and* e2e. P waited behind Q's run. The web suite takes 4 s and needs no lock |
| Agents re-reading docs | ~80 KB at every start | `api.md` (180 lines) and `angular-frontend.md` (171 lines) are four times the 40-line rule. Eight agents read them on Opus, and the 5-hour usage limit stopped six agents at 10:40 |
| Wave tooling | rebuilt every session | `merge-agent.sh` and the lock scripts live in the session scratchpad and are lost on a reboot. The handoff has said so since wave 5 |
| Merge conflicts | 5 in wave 10, all trivial | All in shared registration lines (DI, routes, imports, `PipelineRunner`). Generated files (`schema/*.json`, `generated/artifacts.ts`) went through a three-way merge, when regenerating them is the right step |
| Flaky e2e | 1 test, 3 agents | God's Eye "derived indicator": the dossier was still loading at 15 s under load. Since R it reads place files; recheck it |

### Full pipeline build, step by step (committed build report of the last full build: 140 steps, 1,088 s)

| Step | s | Why it is slow |
|---|---|---|
| `ro-flood-zone-share` (with `ro-flood-zones`) | **714** | Flood polygons × UATs from the 2026 IGSU FileGDB, which never changes |
| `ro-protected-area-share` + `ro-protected-areas` | 125 | Natura 2000 polygons × UATs; the source changes yearly at most |
| `ro-baccalaureate` + `ro-national-evaluation` | 76 | 320 MB of per-candidate files parsed again |
| `ro-population-age-uat` | 32 | 19 ages × 3 sexes × 35 years of TEMPO pivots (cached) |
| first OSM step (`ro-osm-supermarkets`) | 30 | Reads the 335 MB PBF once for every OSM step |
| `places` (new in wave 10) | 75 | Reads all 13.5 M values |
| everything else (≈ 130 steps) | ≈ 110 | Under 10 s each |

So a full build is almost all recomputation of unchanged inputs. Existing ways to skip:
- `--only <ids>`, `--no-dependents`;
- `--changed` (asks each source whether it changed; it does not notice a code change);
- boundaries kept when their code and sources are unchanged (ADR-0034).

What is missing is the same skip for every step on a plain `build`.

## Agents

The isolation rules are the same as in wave 10 (APFS clones, the pipeline lock), with the new tooling from **T**
used as soon as it is merged.

| Agent | Task | Owns | Expected gain |
|---|---|---|---|
| **K**, skip unchanged steps + pipeline caches | • **Skip unchanged steps on a plain `build`** (the boundaries rule from ADR-0034, extended to every step):<br>  – each step records an input fingerprint in the build report: its raw files' hashes, its spec file's hash, its input datasets' versions, and a code hash of the source files it depends on (embedded at compile time; K chooses how fine-grained this is and documents it);<br>  – a step whose fingerprint equals the last one keeps its published files and report entry;<br>  – `--force` rebuilds everything.<br>• **Rarely changing heavy steps** (owner, 2026-12-04: flood zones and protected areas change rarely, so they should not run on every build):<br>  – they are marked `rare` in their builder;<br>  – a plain `build` keeps their published files when their fingerprint is unchanged, which is the normal case;<br>  – they rebuild only when their source file (IGSU zip, Natura 2000 package) or their code changes, with `--force`, or with `build --only <id>`;<br>  – `build --changed` probes their sources as today, so a weekly `--changed` run picks up a new IGSU or Natura release;<br>  – the build report says "kept (unchanged since <date>)" for each.<br>  Target: a no-change full build in ~2 min instead of 18.<br>• **Flood analysis on disk:** cache `FloodZoneAnalysis`'s result under `data/raw` (or `data/cache`), keyed by the raw zip's hash plus an analysis code version. Reuse it when both match, and say so in the build report. A changed source or code redoes it.<br>• **A step-timing table** from the build report (`timings`) in the CLI's final log, to find the next slowest steps.<br>• Check that the rebuild is byte-identical | `Overlays/FloodZones/*`, a small cache helper in `DataAccess`, `PipelineRunner` (log only), tests | No-change full build 18 → ~2 min; after a code change in flood code, ~7 min |
| **N**, incremental place files | `--only x` rewrites only x's entries in each place file. Other datasets' entries are copied from the existing files when their `version` equals the catalog's, and recomputed otherwise. Geography or boundary changes still rebuild everything. Independent check: an incremental run equals a full `--only places` run, byte for byte | `Places/*`, `Tests/Places/*` | 75 s → ~10 s per dataset run |
| **T**, wave tooling in the repo | • `tools/agents/` (dev scripts, not CI):<br>  – `wave-clone.sh <wave> <agents…>`: base and agent clones, a disk check, `data/raw` included;<br>  – `run-locked.sh pipeline\|e2e <clone> <cmd…>`: a pipeline lock and an e2e lock;<br>  – `merge-agent.sh`: as today, plus skipping generated files and running `schema` + `schema:types` afterwards, then a conflict summary;<br>  – `wave-status.sh`: changed files per clone, who holds which lock.<br>• `ai_docs/agent-waves.md`: the wave protocol (phase 0 contract-first, owned files, translation areas, report format), so plans stop repeating it | `tools/agents/*`, `ai_docs/agent-waves.md`, `build-and-run.md` lines | No lost tooling, no 19-min lock waits, fewer conflicts |
| **D**, docs diet | • Split `api.md` and `angular-frontend.md` into focused notes of ≤ 60 lines each:<br>  – pipeline: overview, sources and gotchas, geography, specs, places;<br>  – web: structure and stores, map, God's Eye, analytics, colour and accessibility, place page and search.<br>• `index.md` lists them with one line each, so an agent reads only what its task needs.<br>• `handoff.md` keeps the current session only; older sessions move to `history.md`.<br>• Nothing is lost: a script checks that every old line still exists somewhere | `ai_docs/*`, `Documentation/Roadmap/history.md` | Agents read ~20 KB instead of ~80 KB; fewer usage-limit stops |
| **C**, quick checks | • `./check.sh [web\|dotnet] [paths…]`: lint, format and tsc on changed files only, plus their specs.<br>• .NET: put the all-published-files schema test (now about 1.1 GB with place files) behind a trait; `build-test.sh` still runs it.<br>• e2e: measure 1 vs 2–4 Playwright workers when the machine is quiet, and keep the fastest stable one.<br>• Recheck the God's Eye derived-indicator test: fix its wait, or raise the timeout with a reason | `check.sh`, `Locatrix.Tests` traits, `playwright.config.ts`, that e2e test, `build-and-run.md` lines | Agents' inner loop in seconds; `build-test.sh` −1 min if workers help |

K and N both touch `PipelineRunner`, but only in small, separate places; they are merged by hand as in wave 10. T goes
first in the merge order, so the others' runs can use its lock script.

## Owner decisions (answered 2026-12-04)

1. **Model per agent: mixed.** Sonnet for D (docs), C (checks) and T (scripts); Opus for K and N (pipeline). The main
   session reviews the Sonnet agents' merges more closely.
2. **Dev scripts in the repo: yes.** `tools/agents/` and `check.sh` are local scripts like `build.sh`. No CI or
   workflow files.
3. **Flood cache: under `data/raw`** (git-ignored; `--refresh` clears it).
4. **Steps run only when something they depend on changed** (owner, 2026-12-04): source files, spec, input
   datasets or code. This covers flood zones and protected areas in particular. `--force` and `--only` still rebuild
   on request.

## Acceptance

- Full pipeline build twice in a row: the second run under 3 min (every step skipped and reported as kept), with
  output byte-identical to the first. With `--force`, every step runs; with a changed flood code hash, the analysis
  comes from the disk cache (about 7 min).
- `build --only <dataset>`: place files within 15 s, and identical to `--only places`.
- A wave can be started, checked and merged with `tools/agents/*` after a reboot.
- Every concept note stays ≤ 60 lines, and every old fact is still findable.
- `./build-test.sh` stays green, and its time is recorded before and after.

## Progress

- 2026-12-04, ninth session:
  - Before the wave, `./build-test.sh` took 3 min 49 s. .NET 727, web 559, i18n, e2e 99 passed, 1 skipped, 1 failed:
    `a11y-keyboard.spec.ts:63` ("No place at the centre of the map" after ArrowRight). It passed 3/3 alone, so it is
    flaky under load and was given to C.
  - T ran first and alone (Sonnet, ~3 min), and was merged with its own `merge-agent.sh`. Added: `wave-clone.sh`,
    `run-locked.sh pipeline|e2e` (the old two scripts are wrappers), `wave-status.sh`, generated files regenerated
    rather than merged, a summary that counts, and `ai_docs/agent-waves.md`. Main-session fixes:
    - the merge script refuses when its target is the agent clone itself (a copy run from inside a clone defaulted
      `REAL` to that clone);
    - the "keep a wave to ~5 agents" line was reworded to the owner's "many agents".
  - K and N (Opus), D and C (Sonnet) were cloned with `wave-clone.sh` from the tree with T merged (34 s, 206 GB free).
  - D (Sonnet, ~2 min) merged, with 0 conflicts. `api.md` and `angular-frontend.md` were split into 14 notes of 14–54
    lines, plus `e2e-tests.md`. `index.md` lists them all; older handoff sessions moved to `history.md`. D's checker
    (main session re-ran it): 865 old lines, 836 exact and 5 re-wrapped; 24 unmatched, all headings, old index entries
    or the layout tree (now in `pipeline.md`/`web-structure.md`). Start-up read: pipeline task 31 → 19 KB, web task
    26 → 17–20 KB. `CLAUDE.md`'s note limit was aligned to ~60 lines (plan acceptance).
  - N (Opus, ~27 min) merged. One conflict: D had moved the places bullet out of `database.md`, so N's lines went to
    `place-files.md`. Results:
    - the places step of `build --only <dataset>` takes 2.2–3.6 s instead of 17–70 s, byte-identical to a following
      full `--only places` (3,233 files, 0 differing, 5 runs including a real version change);
    - a state file `places/<CC>/.state.json`;
    - a fixed order bug: a full build and `--only places` wrote datasets in different orders;
    - .NET 745/745 on the real tree after the merge.

    To do after K: fold K's places code hash into `PlaceFilesState.FormatOf()`, so a code change forces a full places
    rebuild without a hand-bumped `FormatVersion`.
  - C (Sonnet, ~29 min) merged, with 0 conflicts. Results:
    - `check.sh`: changed files only, seconds per step. On the real tree after the T/D/N/C merges it took 31 s, OK.
    - Trait `PublishedData` on the all-published-files schema test: 4 s saved in `check.sh`; `build-test.sh` still
      runs it.
    - e2e workers, measured under load 7–22 (100 passed on every run): 1 worker 243 s, 2 158–188 s, 3 190 s, 4
      149–157 s. `workers: 4` is pinned; that was already the default on 8 cores, so there is no gain here.
    - God's Eye derived-indicator assertion: 40 s, with the reason given.
    - `a11y-keyboard.spec.ts:63` was an **app bug**: the centre announcement never re-checked after late rendering.
      Fixed with `map.on('idle')`, which speaks only when the centre changed.
    - C's `./build-test.sh` in its clone took 5 min 07 s under load (green), against 3 min 49 s before the wave on a
      quieter machine. The before/after times are not comparable; re-measure when the machine is quiet.
  - K (Opus, ~56 min) merged. `PipelineRunner` three-way merged with N's change cleanly; `database.md` conflicted with D
    again (K's facts kept in D's layout); `schema/` and the TS types were regenerated by `merge-agent.sh`.
    - K's own runs in its clone:
      - full `build` 21:57;
      - **no-change `build` 3.4 s** (139 of 141 steps kept), byte-identical apart from `build-report.json`;
      - a comment changed in a flood builder: 6:10, the flood analysis read from the disk cache in 0.14 s instead of
        715 s.
    - ADR-0038: per-folder code groups hashed at compile time; `--force`; `IRareStep`; `DiskComputeCache` under
      `data/raw/_computed`.
    - Main-session joins between K and N:
      - `--force` also makes the place files rebuild in full;
      - K's `StepCode.PlacesHash` is part of N's `PlaceFilesState.FormatOf`, so a places code change rebuilds every
        place file (+1 test).
    - .NET 771/771 after merging all five agents. K's 27 MB flood cache file was copied into the real `data/raw`.
    - Open owner decisions from K:
      1. `build-report.json` grows from 2.9 to 5.7 MB (per-step source file lists, mostly ~2,730 TEMPO queries);
         a sidecar file is possible.
      2. Code groups are per folder: a change in `Datasets/` or `Overlays/` reruns all source steps (~6 min).
      3. Boundaries still key on the assembly MVID: any BusinessLogic change rebuilds them and the place files (~30 s).
      4. The flood "valid until" warning is not re-evaluated while the flood steps are kept.
  - Main session on the real tree:
    - copied the clones' `data/raw` (with K's flood cache);
    - full `build`: 6 min 36 s, 141 ran, 0 failed; only the place files (new order + `.state.json`) and the report
      changed;
    - second `build`: **2.8 s**, 139 kept, byte-identical apart from `build-report.json`;
    - `--only ro-tourism-intensity`: 2.0 s;
    - `./build-test.sh`: **4 min 04 s, green**. .NET 771, web 559, i18n 977/977, e2e 100 passed, 1 skipped. The
      keyboard-centre and God's Eye tests passed (8.6 s, 6.8 s).
  - Acceptance:
    - second full build under 3 min and byte-identical: ✅;
    - `--force` runs every step: ✅ (test);
    - flood code change uses the disk cache: ✅ (K, run C);
    - `--only` place files within 15 s and equal to `--only places`: ✅ (N: 2.2–3.6 s, 0 differing);
    - wave scripts in the repo: ✅;
    - notes ≤ 60 lines with every fact findable: ✅, except `build-and-run.md` at 66 lines;
    - `build-test.sh` green with times recorded: ✅.
- Owner, after the wave ("go with your recommendations"):
  - `.state.json` is committed;
  - the report sidecar goes into wave 11 (agent R, plan 04f);
  - code groups stay per folder.
