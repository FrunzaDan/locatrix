# Agent waves (parallel agents in APFS clones)

Read when: more than one agent works on this repo at once, or you plan such work.
Last verified: 2026-12-25, 1c49b69d

## What it is

How a wave of parallel agents runs: the main session plans, merges and verifies; agents work in clones. A wave starts
only on the owner's go. Scripts and the brief template: `tools/agents/` (README, `brief-common.md`).

## Plan and phase 0

- One plan per running wave: `Documentation/Roadmap/agent-plan-<date>.md`: what exists (measured), owner questions
  (recommendation first; "assumed" until answered), ADRs, agents (model, work, owned files, port), phase 0, merge
  order, progress. When done: open items to the roadmap or status, delete the plan.
- Phase 0 (main session, before any clone): shared contracts first; one translation area per agent; registration
  anchors and owned files per agent, overlaps named in the plan.

## Clones and locks

- `wave-clone.sh <wave-dir> <agent>:<port> …` (`cp -cR`; refuses below 20 GB free). No `npm ci`/`build.sh` in the
  repo while cloning.
- Pipeline only via `run-locked.sh pipeline <clone> build --only <ids>`; `npm run build` and e2e only via
  `run-locked.sh e2e <clone> …` with the agent's `E2E_PORT`. A pipeline and an e2e run never overlap (8 GB machine).
- `dotnet build`/`test`/`format` via `tools/agents/dotnet-queued.sh <command…>` (two machine-wide slots), in the
  foreground; never a second build in one clone.
- `wave-status.sh <wave-dir>`: changed files per clone, lock holders.

## Rules every agent follows

- Only its own clone, absolute paths; no git that changes anything, no `run.sh`, no CI files. `status.md`,
  `handoff.md`, `index.md` and the roadmap belong to the main session; other notes go in the report as "Doc lines".
- No flood id or full build unless the brief says so; no new package without a licence check.
- The repo's code rules ([conventions](../architecture/conventions.md)); keyboard use and axe pass; nothing claimed to work unbuilt or untested.
- Report, max 15 lines: files changed, checks with counts and timings, sources with licence quotes, doc lines, open questions.

## Merge (main session, in the plan's order)

1. `NO_REGEN=1 tools/agents/merge-agent.sh <clone> <base>`; resolve conflicts (usually registration lines).
2. `rsync -a --ignore-existing <clone>/data/raw/ data/raw/`.
3. Records changed: regenerate schemas and TS; `build --only <touched ids>` (published data is never merged).
4. After the last merge: `./build-test.sh` (owner usually skips e2e in waves: `--skip-e2e`, and say no browser check),
   then status, handoff, roadmap.

## Who owns what

| Area | Paths |
|---|---|
| One source or product | its module folder in `Locatrix.BusinessLogic/`, the matching folder in `Locatrix.Tests/`, its `*.source.json` and `Localisation/ro/*.json` |
| One page | `src/UI/src/app/features/<page>/`, its `src/UI/src/locale/<area>.ro.xlf`, its specs in `src/UI/e2e/` |
| Main session only | `Locatrix.Domain` records, `schema/`, `interfaces/generated/`, `PipelineModules.All`, `app.routes.ts`, `palette.ts`, `package.json`, `CLAUDE.md`, `ai_docs/index.md` |

Contract first: the main session changes the C# record, runs the CLI's `schema` and `npm run schema:types`, and only then are the clones made.
