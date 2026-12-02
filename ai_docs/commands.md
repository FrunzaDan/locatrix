# Commands

All verified on Node 26.13 / npm 12.2 / .NET SDK 10.0.401 (macOS).

## Root scripts (sibling-repo convention: numbered `==> [n/N]` steps, `set -euo pipefail`)
- `./build.sh [--skip-tests] [--skip-e2e]`: .NET restore/build -warnaserror/format check/test, then web
  npm ci/format:check/lint/build/test, then the e2e suite. No pipeline. Run it before saying a change works.
- `./run.sh [--rebuild-data|--refresh-data]`: pipeline if asked or if catalog.json is missing, then `npm start -- --open`
- build.sh renames node_modules before deleting it: plain `npm ci` hits ENOTEMPTY here when Finder
  writes a .DS_Store mid-delete

## Web (run in apps/web)
- `npm ci`: install
- `npm start`: dev server at http://localhost:4210 (fixed in angular.json; siblings use 4201–4209).
  Restart it after editing `angular.json`.
- `npm run format` / `npm run format:check`: Prettier over src and e2e
- `npm run lint`: angular-eslint, must stay clean
- `npm test -- --watch=false`: Vitest via `ng test`
- `npm run build`: production build with budgets (initial ≤ 700 kB warn, 1.2 MB error)

## .NET (run from the repo root)
- `dotnet build platform/Locatrix.slnx`: TreatWarningsAsErrors is on
- `dotnet format platform/Locatrix.slnx [--verify-no-changes]`: style from the root .editorconfig
- `dotnet test --solution platform/Locatrix.slnx`: Microsoft.Testing.Platform (xUnit v3)
- `dotnet run --project platform/src/Locatrix.Cli -- build [--refresh] [--only <id>] [--out <dir>] [--raw <dir>]`
  - default output is `apps/web/public/data`; raw cache is `data/raw` (git-ignored)
  - a cached run takes about 3 s; `--refresh` downloads everything again
  - `--only <dataset or overlay id>` keeps the others' catalog entries and build-report steps

## End-to-end suite (apps/web/e2e, Playwright)
- `npm run build && npm run e2e`: serves `dist/` on port 4400 (`E2E_PORT`) and runs Chromium with SwiftShader
  (MapLibre needs WebGL2; headless `--disable-gpu` has none). First time: `npx playwright install chromium`.
- External hosts are blocked, so the map runs without a basemap; `E2E_NETWORK=1` allows them.
- Expected values are read from `dist/.../data`, never typed in. A console error fails the test.
- Report: `npx playwright show-report playwright-report`; traces for failures in `test-results/`.

## Shell gotchas (this machine)
- `cat` is aliased to bat and `ls` to eza. Use `command cat` / `command ls` in scripts.
- zsh: never use `path` as a variable name (it overwrites PATH).
