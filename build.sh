#!/usr/bin/env bash
# Restores, builds, format-checks and tests the .NET data pipeline (src/API/LocatrixApi), then
# installs dependencies, checks formatting and linting, builds and tests the Angular app
# (src/UI), and runs the end-to-end suite in a real browser against the production build.
# It does not download data: ./run.sh --rebuild-data runs the pipeline.
# Pass --skip-tests to skip all test steps, or --skip-e2e to skip only the browser tests.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SLN="$ROOT_DIR/src/API/LocatrixApi/Locatrix.slnx"
UI_DIR="$ROOT_DIR/src/UI"

SKIP_TESTS=0
SKIP_E2E=0
for arg in "$@"; do
  case "$arg" in
    --skip-tests) SKIP_TESTS=1 ;;
    --skip-e2e) SKIP_E2E=1 ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: $0 [--skip-tests] [--skip-e2e]" >&2
      exit 1
      ;;
  esac
done

# npm ci deletes node_modules itself, but on macOS that intermittently fails with ENOTEMPTY
# when Finder writes a .DS_Store into a folder while it is being deleted. Renaming the folder
# first cannot race like that; the renamed copy is then deleted, retrying a few times.
remove_old_node_modules() {
  [[ -d node_modules ]] || return 0
  local stale="node_modules.stale-$$"
  mv node_modules "$stale"
  for _ in 1 2 3; do
    rm -rf "$stale" 2>/dev/null && return 0
    sleep 1
  done
  echo "    Warning: could not fully delete src/UI/$stale; delete it by hand." >&2
}

echo "==> [1/7] Checking prerequisites"
missing=()
for cmd in dotnet node npm; do
  command -v "$cmd" >/dev/null 2>&1 || missing+=("$cmd")
done
if [[ ${#missing[@]} -gt 0 ]]; then
  echo "Missing required tool(s): ${missing[*]}" >&2
  echo "  - .NET 10 SDK: https://dotnet.microsoft.com/download" >&2
  echo "  - Node.js (includes npm): https://nodejs.org/" >&2
  exit 1
fi

echo "==> [2/7] Restoring .NET solution"
dotnet restore "$SLN"

echo "==> [3/7] Building and format-checking .NET solution"
# Warnings fail the build here too (TreatWarningsAsErrors in src/API/LocatrixApi/Directory.Build.props).
dotnet build "$SLN" --no-restore --configuration Debug -warnaserror
dotnet format "$SLN" --verify-no-changes --no-restore

echo "==> [4/7] Running .NET tests"
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  echo "    Skipped (--skip-tests)"
else
  # dotnet finds global.json (which selects Microsoft Testing Platform) by walking up
  # from the current directory, so run from the repo root wherever this script was started.
  (cd "$ROOT_DIR" && dotnet test --solution "$SLN" --no-build --configuration Debug)
fi

echo "==> [5/7] Checking formatting, linting and building Angular app"
(
  cd "$UI_DIR"
  remove_old_node_modules
  npm ci
  npm run format:check
  npm run lint
  npm run build
)

echo "==> [6/7] Running Angular tests"
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  echo "    Skipped (--skip-tests)"
else
  (
    cd "$UI_DIR"
    npm test -- --watch=false
  )
fi

echo "==> [7/7] Running end-to-end tests (Playwright, production build)"
if [[ "$SKIP_TESTS" -eq 1 || "$SKIP_E2E" -eq 1 ]]; then
  echo "    Skipped"
else
  (
    cd "$UI_DIR"
    # Downloads Playwright's Chromium once (into the user's cache); later runs find it and do nothing.
    npx playwright install chromium
    npm run e2e
  )
fi

echo "==> Build complete."
