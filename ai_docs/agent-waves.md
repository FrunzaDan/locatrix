# Agent waves (parallel agents in APFS clones)

## What it is

How a wave of parallel agents runs (waves 8-11a). Scripts: `tools/agents/` (README there). The main session plans,
merges and verifies; agents work in clones. The plan is a file `Documentation/Roadmap/agent-plan-<date>.md`.

## Phase 0 (main session, before any clone)

- Shared contracts first (records, interfaces, `LocatrixDataSource` members, schema kinds), so agents build on them.
- One translation area file per agent (created, listed in `angular.json`), so `.xlf` files never collide.
- Route slots and registration lines (DI, routes, `PipelineRunner`) placed for each agent, or listed as hand-merge.
- Owned files per agent in the plan's table; overlaps named, merged by hand afterwards.

## Clones and locks

- `tools/agents/wave-clone.sh <wave-dir> <agents…>`: base + one clone per agent at the same moment (`cp -cR`, ~20 s,
  `data/raw` included; refuses below 20 GB free). Unchanged `base` is read-only.
- Pipeline only via `run-locked.sh pipeline <clone> build --only <ids>`; `npm run build` and e2e only via
  `run-locked.sh e2e <clone> <command…>` with your own `E2E_PORT` (wave 11a: K 4411 … T 4415; wave 11: R 4421, H 4422,
  W 4423, P 4424, E 4425, Q 4426, B 4427; wave 12: G 4431, K 4432, N 4433, F 4434, V 4435, H 4436, S 4437; wave 13: A 4441, K 4442, V 4443, D 4444, U 4445, C 4446, S 4447, T 4448). One spec: `… run-locked.sh e2e <clone> npm run e2e -- e2e/<spec>.ts` (Playwright needs
  its config; a bare `npx playwright test e2e/x.ts` fails with "Invalid URL").
  The web unit suite (~4 s), single specs and `dotnet build/test` need no lock (wave 10 waited up to 19 min for one).
- `wave-status.sh <wave-dir>`: changed files per clone, lock holders.

## Rules every agent follows

- Only its own clone, absolute paths; the real repo and other clones are read-only. No git that changes anything, no
  `run.sh`, no CI files. `status.md`, `handoff.md`, `index.md`, the roadmap: main session only.
- Never a flood id or a full build unless the brief says so. No new package without a licence check (stop and report).
- C#: nullable, warnings as errors, `dotnet format --verify-no-changes`. TS: strict, no `any`, lint, format check.
- Every value shown comes from a published file with its credits; colours from `palette.ts`; no hard-coded country or
  level id; UI text marked with ids in the agent's area and translated; keyboard use, axe passes.
- Notes it does not own: put the lines in the report under "Doc lines". Do not claim anything works unbuilt/untested.

## Report format (the agent's last message)

Files changed (new/modified/deleted); what was checked and how, with counts and timings; sizes or times before and
after; "Doc lines"; anything open or needing an owner decision.

## Merge order and steps (main session)

1. Merge in the plan's order (tooling first, so later agents use it): the real repo's `tools/agents/merge-agent.sh <clone>`; resolve
   conflict markers (usually registration lines); it regenerates `schema/` and the TS types when records changed.
2. Copy each clone's `data/raw` into the real cache: `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`.
3. `build --only <touched ids>` for the data that changed (published data is never merged).
4. `./build-test.sh`; then update status, handoff, roadmap and index.

## Models and load

Sonnet for well-specified agents (docs, checks, scripts); Opus for pipeline and cross-cutting work; review Sonnet merges
more closely. 8 GB RAM: one pipeline and one build/e2e at a time; the owner wants many agents per wave, so the locks serialise heavy runs.
.NET on 8 GB: `dotnet build <sln> -m:1` (a parallel build can be killed, exit 137), then `dotnet test --solution <sln>
--no-build` without `-m:1` (with it, MTP runs zero tests, exit 5). `wave-status.sh` lists only clones, not scratch folders.
