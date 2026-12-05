#!/usr/bin/env bash
# Builds everything (./build.sh), then checks and tests it: .NET format check and tests, the
# Angular app's Prettier check, lint and tests, and the end-to-end suite in a real browser against
# the production build. It does not download data: ./run.sh --rebuild-data runs the pipeline.
# Pass --skip-tests to skip all test steps, or --skip-e2e to skip only the browser tests. While working, --changed
# runs only the browser tests the uncommitted changes can affect (src/UI/e2e/affected.mjs); before a commit or at the
# end of a wave, run it without options.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SLN="$ROOT_DIR/src/API/LocatrixApi/Locatrix.slnx"
UI_DIR="$ROOT_DIR/src/UI"

SKIP_TESTS=0
SKIP_E2E=0
CHANGED=0
for arg in "$@"; do
  case "$arg" in
    --skip-tests) SKIP_TESTS=1 ;;
    --skip-e2e) SKIP_E2E=1 ;;
    --changed) CHANGED=1 ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: $0 [--skip-tests] [--skip-e2e] [--changed]" >&2
      exit 1
      ;;
  esac
done

echo "==> [1/6] Building everything (build.sh)"
"$ROOT_DIR/build.sh"

echo "==> [2/6] Format-checking .NET solution"
dotnet format "$SLN" --verify-no-changes --no-restore

echo "==> [3/6] Running .NET tests"
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  echo "    Skipped (--skip-tests)"
else
  # dotnet finds global.json (which selects Microsoft Testing Platform) by walking up
  # from the current directory, so run from the repo root wherever this script was started.
  (cd "$ROOT_DIR" && dotnet test --solution "$SLN" --no-build --configuration Debug)
fi

echo "==> [4/6] Checking formatting, linting and translations of the Angular app"
(
  cd "$UI_DIR"
  npm run format:check
  npm run lint
  # The artifact types generated from schema/ are current and the hand-written interfaces mirror them (ADR-0033).
  npm run schema:check
  # Every message translated, none stale or in the wrong area file (ADR-0026).
  npm run i18n:missing -- --strict
)

echo "==> [5/6] Running Angular tests"
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  echo "    Skipped (--skip-tests)"
else
  (
    cd "$UI_DIR"
    npm test -- --watch=false
  )
fi

echo "==> [6/6] Running end-to-end tests (Playwright, production build)"
if [[ "$SKIP_TESTS" -eq 1 || "$SKIP_E2E" -eq 1 ]]; then
  echo "    Skipped"
else
  (
    cd "$UI_DIR"
    # Downloads Playwright's Chromium once (into the user's cache); later runs find it and do nothing.
    npx playwright install chromium
    # Everything else in parallel, then the response-time specs one at a time (project "timing"), so the other
    # workers' load does not decide their result. Both always run; the step fails if either does.
    if [[ "$CHANGED" -eq 1 ]]; then
      node e2e/affected.mjs --run
      exit
    fi
    status=0
    npm run e2e -- --project=desktop || status=1
    E2E_REPORT=../playwright-report-timing npm run e2e -- --project=timing || status=1
    exit "$status"
  )
fi

echo "==> Build and tests complete."
