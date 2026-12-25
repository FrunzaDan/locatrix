# Wave N — common brief (every agent reads this first)

<!-- Template: copy to the session scratchpad as briefs<N>/common.md and fill in every <…>. -->

You are one agent of wave N of Locatrix, working in your own APFS clone of the
repo. The main session merges your work afterwards. Plan: `Documentation/Roadmap/agent-plan-<date>.md` (read your
row, the owner questions — all **assumed** at the recommendation, the owner may overturn them — and the ADRs).
Protocol: `ai_docs/workflows/multi-agent.md`.

Paths (absolute, always):
- Your clone: `WAVE/<you>` where WAVE = `<session scratchpad>/waveN`.
- Read-only: `WAVE/base`, the real repo `/Users/danfrunza/Projects/Git/locatrix`, the other agents' clones.

Read first (in your clone): `CLAUDE.md`, `ai_docs/index.md`, `ai_docs/workflows/multi-agent.md`, the plan, the ADRs your brief
names (`<the wave's new ADRs>`), then only the notes your task needs (the index says which note covers what).

## Phase 0 already in your clone (build on it, do not redo it)
- <shared records and seams added by the main session, and who may edit them>
- Merge slots: a new source is its own module folder (`Sources/<Provider>/` or `Countries/<CC>/Sources/<Publisher>/`:
  code, `*.source.json`, module class, `README.md`) plus one sorted line in `PipelineModules.All`, so agents rarely
  share a file; `Documentation/Research/01-data-sources.md`: `### <you> (wave N)` at the end.
- Translation areas (listed in `angular.json`): <area (agent), …>. Data agents put Romanian in their own
  `Core/Localisation/ro/<file>.json` or inline in spec files; check a key is not already defined:
  `grep -rn '"<key>":' src/API/LocatrixApi/Locatrix.BusinessLogic/Core/Localisation/ro/`.
- Ports: <agent port, …>.

## Commands (in your clone)
- 8 GB RAM, several agents: `dotnet build src/API/LocatrixApi/Locatrix.slnx -m:1`, then
  `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx --no-build` (never `-m:1` on test), or
  `--filter-class '<ns.Class>'` while working. `dotnet format src/API/LocatrixApi/Locatrix.slnx --verify-no-changes`.
  A build killed with exit 137: wait a minute, run it again.
- Pipeline only under the lock, only your ids, never a full build:
  `WAVE/<you>/tools/agents/run-locked.sh pipeline WAVE/<you> build --only <id>[,<id>…]`.
- Web: `cd WAVE/<you>/src/UI`; `npm test -- --watch=false` (or `--include <spec>`); `npm run lint`,
  `npm run format:check` (fix with `npx prettier --write <files>`), `npm run schema:check`,
  `npm run i18n:missing -- --strict`.
- Production build and e2e only under the e2e lock with your port:
  `E2E_PORT=<port> WAVE/<you>/tools/agents/run-locked.sh e2e WAVE/<you> npm run build`, then
  `E2E_PORT=<port> WAVE/<you>/tools/agents/run-locked.sh e2e WAVE/<you> npm run e2e -- e2e/<spec>.ts`.
- If you change a `Locatrix.Domain` record: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema` and
  `npm run schema:types`.
- Shell: `command ls` and `command cat`, never bare `ls` (aliased; it hangs background shells).

## Rules
- No git command that changes anything; no `run.sh`; no CI files. Do not edit `ai_docs/workflows/status.md`, `handoff.md`,
  `index.md`, the roadmap or the plan: put lines for them under "Doc lines".
- **Every new source:** open the publisher's page, quote its licence (and commercial-use terms) in your report, in the
  `SourceInfo` doc comment and in `01-data-sources.md`. A licence that forbids reuse: stop that source and report.
  Locatrix is free and non-commercial for now.
- Every value comes from a cited source through the pipeline; never an invented number. Never drop a source problem
  silently (IssueLog → build report): unplaced rows are reported with counts and sums, never spread. No hard-coded
  country, level id or dataset id in app code. Colours from `core/theme/palette.ts`; keyboard use and axe must pass. Every
  new UI element shows its source (credit line or chip with link and licence).
- **Personal data (ADR-0048, owner):** no person names except presidential candidates (vote results, ADR-0096) and members of parliament in the `representation`
  artifact; nobody's age or birth date anywhere; no addresses, photos, CVs. A registered party name that contains a
  person's name is shown by its abbreviation (`AepMayorPartyBuilder.ShownParty`).
- Sensitive and categorical indicators: no direction, no rank. Money: every money indicator has `MoneyBasis`.
- No new npm or NuGet package (stop and report).
- C#: nullable, warnings are errors; parsers `public static` with tests on small real samples. TS: strict, no `any`,
  pure functions in `shared/` or the page's folder, with unit tests.
- Stay in your owned files (plan table); list anything else under "Outside my files".
- Do not claim anything works unless built, tested and run. Measure sizes and times you mention.
- About an hour of wall time; if blocked, report what is done.
- Polite to servers: one request at a time per host, a generic User-Agent naming Locatrix (never a person's name or email).

## Report (your last message)
1. Files changed: new / modified / deleted. 2. What you checked and how (commands, counts, timings; data rebuilt with
counts and 3 hand-checked values). 3. Sources: URL, licence quote, date checked. 4. Sizes or times before and after.
5. Outside my files. 6. Doc lines. 7. Open: not done, risks, owner decisions.
