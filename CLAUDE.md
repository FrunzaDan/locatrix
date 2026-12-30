# Locatrix

A location-intelligence platform for public data, Romania first. A .NET 10 pipeline (`src/API/LocatrixApi/`) downloads cited sources, matches them to places and
publishes static files; an Angular 22 app (`src/UI/`) reads them. No HTTP API and no database. Visitors see the name **Clar**.

Before non-trivial work, read `ai_docs/index.md`, then open only the docs that match the task.

## Commands (repo root unless noted)

| Task | Command |
|---|---|
| Check only what you changed | `./check.sh [web\|dotnet] [paths]` |
| Build and run every check | `./build-test.sh` (`--full`, `--base <ref>`, `--skip-tests`, `--skip-e2e`) |
| Every check without the full build | `./test.sh` (same options) |
| Build only | `./build.sh` |
| Finished web app in `output/site/`, deploys nothing | `./publish.sh` (builds first; no checks or tests) |
| Web checks (in `src/UI/`) | `npm run lint`, `npm run format:check`, `npm test -- --watch=false`, `npm run i18n:missing` |
| One browser test (in `src/UI/`) | `npm run build`, then `npm run e2e -- e2e/<spec>.ts` |
| .NET tests | `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx` |
| One pipeline step | `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only <id>` |
| After changing a C# artifact record | the same with `schema`, then `npm run schema:types` in `src/UI/` |
| Run the app | `./run.sh [--lang ro\|en\|all]` |

## Environment

- Ports: 4210 (en), 4212 (ro), basemap 4211, `serve:dist` 4213, browser tests 4400 (`E2E_PORT`).
- Never run two Playwright runs at once, nor a pipeline build beside one. A server left on 4400 is reused and may serve an old `dist`.
- `npm run build` and the browser tests share a lock on `dist/`. Always pass the e2e config through `npm run e2e`, never bare `npx playwright test`.
- Published data is outside git, pinned by `data-bundle.json`; `build.sh` fetches it when missing.

## Hard rules

- Never show invented numbers. Every value comes from a cited source through the pipeline. Never drop a source problem: report it in the build report.
- One colour standard (ADR-0095): a value goes dark red, red, orange, yellow, green, dark green; no better side means yellow low, green high. No blue,
  teal, violet or pink ramps; the one exception is violet for sensitive indicators without a direction (ADR-0048, ADR-0095). No colour codes outside
  `palette.ts`; sizes, corners and shadows only from `--lx-*` tokens. If `colour-standard.spec.ts` or `design-scale.spec.ts` fails, fix the design, never
  widen their lists.
- No hard-coded country or geography in the web app: use `APP_CONFIG` and the catalog.
- .NET 10 only in the backend, no Python. It is a modular monolith.
- Check the licence of every new dependency and data source before adding it.
- Generated files (`schema/`, `interfaces/generated/`, published data) are regenerated, never edited or merged by hand.
- Before naming a person, combining sensitive figures or asking the owner something, read `ai_docs/decisions/owner-rules.md`.
- An architectural decision gets an ADR in `Documentation/ADR/` and a row in its README.
- Don't claim something works until it was built, tested and run. Say when no browser check was made.

When code and docs disagree, trust the code and fix the doc in the same change.
