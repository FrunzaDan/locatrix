# Agent waves (parallel agents in APFS clones)

## What it is

How a wave of parallel agents runs. The main session plans, merges and verifies; agents work in clones. Scripts:
`tools/agents/` (README there).

## The plan file

- One file per running wave: `Documentation/Roadmap/agent-plan-<date>.md` with: what we have today (measured), owner
  questions (recommendation first; "assumed" until answered), ADRs written before phase 0, the agents table (model,
  work, owned files, port), phase 0, merge order, Progress (one entry per merge, with the checks and numbers).
- When the wave is done: a few lines in `history.md` (what was built, the gate's numbers), the open items to the
  roadmap or status, then delete the plan.

## Phase 0 (main session, before any clone)

- Shared contracts first (records, interfaces, schema kinds), so agents build on them.
- One translation area file per agent (listed in `angular.json`), so `.xlf` files never collide.
- Registration anchors (`// wave N <agent>` in `SourceRegistry.All`, the DI file, `01-data-sources.md`) and owned
  files per agent; overlaps named in the plan and merged by hand.

## Clones and locks

- `wave-clone.sh <wave-dir> <agent>:<port> …`: base + one clone per agent at once (`cp -cR`; refuses below 20 GB free;
  base read-only). First check no `npm ci`/`build.sh` runs in the repo (wave 17: one replaced `node_modules` mid-copy).
  Ports `44N1`… per wave (16: 4481–; 17: 4491–; UX 4511–); one per agent that runs e2e.
- Pipeline only via `run-locked.sh pipeline <clone> build --only <ids>`; `npm run build` and e2e only via
  `run-locked.sh e2e <clone> npm run e2e -- e2e/<spec>.ts` with the agent's `E2E_PORT` (a bare `npx playwright test`
  fails with "Invalid URL"). Web unit tests and `dotnet build/test` need no lock.
  A pipeline and an e2e run never overlap (wave 22: together they swapped 9 GB); time e2e only with no pipeline running.
- `wave-status.sh <wave-dir>`: changed files per clone, lock holders. Briefs: `tools/agents/brief-common.md` (template)
  + one short brief per agent from the plan.

## Rules every agent follows

- Only its own clone, absolute paths; no git that changes anything, no `run.sh`, no CI files. `status.md`,
  `handoff.md`, `index.md` and the roadmap are the main session's.
- Never a flood id or a full build unless the brief says so. No new package without a licence check.
- C#: nullable, warnings as errors, `dotnet format --verify-no-changes`. TS: strict, no `any`, lint, format check.
- Every value from a published file with its credits; colours from `palette.ts`; no hard-coded country or level; UI
  text marked and translated; keyboard use and axe pass.
- Shell: `command ls`, `command cat` (bare `ls` is eza and hung background shells).
- Notes it does not own go in the report under "Doc lines". Nothing is claimed to work unbuilt or untested.

## Report (the agent's last message)

Files changed; what was checked and how, with counts and timings; sizes before and after; sources with licence quotes
and dates; "Doc lines"; open items and owner questions.

## Merge (main session, in the plan's order)

1. `NO_REGEN=1 tools/agents/merge-agent.sh <clone> <base>`; resolve conflict markers (usually registration lines).
2. `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`.
3. Records changed: `Locatrix.Cli -- schema`, `npm run schema:types`. Then `build --only <touched ids>` (published data
   is never merged).
4. After the last merge: `./build-test.sh`, then status, handoff, roadmap, history.

## Machine (8 GB)

One pipeline and one build/e2e at a time (locks). `dotnet build … -m:1` (else exit 137), `dotnet test … --no-build`
without `-m:1` (zero tests). Agents stopped by the usage limit resume with a message after the reset.
