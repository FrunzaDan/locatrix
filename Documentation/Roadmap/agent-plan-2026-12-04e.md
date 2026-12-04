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
