# Agent wave tools

Local development scripts for running a wave of parallel agents in APFS clones (no CI; the owner handles git).
The protocol and the plans: `Documentation/Roadmap/agent-plan-*.md`. Wave 11a (agent T) turns these into
`wave-clone.sh`, `run-locked.sh pipeline|e2e`, `wave-status.sh` and a smarter merge.

- `run-pipeline-locked.sh <clone> <cli args…>`: one pipeline at a time on the machine (8 GB RAM; a pipeline peaks
  at ~3 GB).
- `run-ui-locked.sh <clone> <command…>`: one heavy web command (`npm run build`, e2e) at a time; run it in
  `<clone>/src/UI`, with your own `E2E_PORT`.
- `merge-agent.sh <agent clone> [base clone]`: three-way merge of an agent's changes into this repo (published data
  and build outputs skipped). Conflicts get markers and are listed. Afterwards regenerate `schema/` and the TS types
  if any record changed.

Locks live in `$LOCATRIX_LOCK_DIR` (default `$TMPDIR/locatrix-locks`). Clone with `cp -cR <repo> <dir>/<name>`,
taking the base clone at the same moment.
