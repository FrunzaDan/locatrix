# Agent wave tools

Local development scripts for running a wave of parallel agents in APFS clones (dev tools, not CI; the owner handles
git). The protocol: [ai_docs/agent-waves.md](../../ai_docs/agent-waves.md). Plans: `Documentation/Roadmap/agent-plan-*.md`.
All scripts are zsh for macOS.

- `wave-clone.sh <wave-dir> <agent[:port]…>`: `<wave-dir>/base` and one clone per agent, from this repo at one
  moment (`cp -cR`, instant, `data/raw` and `node_modules` included). Prints free disk (refuses below 20 GB,
  `MIN_FREE_GB`), refuses to overwrite a clone, prints each clone and the `E2E_PORT` given after its colon (the
  plan's table; letters are reused across waves, so the script keeps no table).
- `run-locked.sh pipeline <clone> <cli args…>`: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- <args…>`
  in the clone, holding `pipeline.lock` (a pipeline peaks at ~3 GB; 8 GB machine).
- `run-locked.sh e2e <clone> <command…>`: `<command…>` in `<clone>/src/UI` holding `e2e.lock`; for `npm run build`
  and `npm run e2e`, with your own `E2E_PORT`. The web unit suite and `dotnet build/test` need no lock.
  The two kinds exclude each other (wave 22): an e2e run starts only while no pipeline runs, and a pipeline waits
  while an e2e run is running (`e2e.lock/running`); `LOCATRIX_EXCLUSIVE=0` turns it off.
  Locks are `mkdir` dirs in `$LOCATRIX_LOCK_DIR` (default `$TMPDIR/locatrix-locks`) with `pid` and `who`; a dead pid
  is a stale lock and is removed; the wait is printed every minute; the exit code is the command's.
  `run-pipeline-locked.sh` and `run-ui-locked.sh` are thin wrappers (older plans).
- `merge-agent.sh <agent clone> [base clone]`: three-way merge into this repo (env `REAL` = another target tree,
  `NO_REGEN=1` = do not regenerate). Skips published data, `data/raw` and build outputs, and never merges the
  generated `schema/*.json` and `generated/artifacts.ts`; when one of those or a `Locatrix.Domain` file changed
  (and there are no conflicts) it runs `Locatrix.Cli -- schema` and `npm run schema:types`. Ends with counts
  (taken / merged / new / deleted / generated-skipped / conflicts) and the conflict list; exit 1 on conflicts.
- `wave-status.sh <wave-dir>`: per clone, the files changed against `base` (same excludes), and who holds which lock
  now, with its age.
