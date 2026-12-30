#!/usr/bin/env bash
# Checks and tests everything without a full build: .NET format check and tests, the Angular app's Prettier check,
# lint, e2e type check and tests, and the end-to-end suite in a real browser against the production build. First
# compiles what changed in the .NET solution; the web app's production build is made only for the browser tests.
# ./build-test.sh is the same after a full build (./build.sh). It does not download data: ./run.sh --rebuild-data
# runs the pipeline.
# --skip-tests skips all test steps, --skip-e2e only the browser tests. By default only the browser tests that the
# uncommitted changes can affect run (src/UI/e2e/affected.mjs), or the changes since --base; --full runs every one.
# --build runs ./build.sh first (./build-test.sh does that).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"
SLN="$ROOT_DIR/src/API/LocatrixApi/Locatrix.slnx"
UI_DIR="$ROOT_DIR/src/UI"

BUILD=0
SKIP_TESTS=0
SKIP_E2E=0
FULL=0
BASE=HEAD
usage() {
  echo "Usage: ./test.sh [--full | --base <git ref>] [--skip-tests] [--skip-e2e]         checks and tests only" >&2
  echo "       ./build-test.sh [--full | --base <git ref>] [--skip-tests] [--skip-e2e]   builds everything first" >&2
}
while [[ $# -gt 0 ]]; do
  case "$1" in
    --build)
      BUILD=1
      SCRIPT_NAME=build-test.sh
      ;;
    --skip-tests) SKIP_TESTS=1 ;;
    --skip-e2e) SKIP_E2E=1 ;;
    --full) FULL=1 ;;
    --changed) ;; # the default tier (before wave 22 it was the opt-in; kept so old commands still work)
    --base)
      if [[ $# -lt 2 ]]; then
        echo "--base needs a git ref" >&2
        usage
        exit 1
      fi
      BASE="$2"
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
  shift
done
if [[ "$FULL" -eq 1 && "$BASE" != HEAD ]]; then
  echo "--full runs every spec: --base does not apply" >&2
  usage
  exit 1
fi
if ! git -C "$ROOT_DIR" rev-parse --verify --quiet "$BASE^{commit}" >/dev/null; then
  echo "--base $BASE is not a commit" >&2
  exit 1
fi

if [[ "$BUILD" -eq 1 ]]; then
  step "[1/6] Building everything (build.sh)"
  run_script build.sh
else
  step "[1/6] Compiling what changed in the .NET solution, checking the npm packages" \
    "correct the errors listed above; warnings count as errors."
  dotnet build "$SLN" --configuration Debug -warnaserror
  (cd "$UI_DIR" && npm_packages)
fi

step "[2/6] Format-checking .NET solution" \
  "run: dotnet format src/API/LocatrixApi/Locatrix.slnx (it corrects the files listed above)."
dotnet format "$SLN" --verify-no-changes --no-restore

step "[3/6] Running .NET tests" \
  "each failed test is named above, with what it expected and what it got."
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  skipped "--skip-tests"
else
  # dotnet finds global.json (which selects Microsoft Testing Platform) by walking up
  # from the current directory, so run from the repo root wherever this script was started.
  (cd "$ROOT_DIR" && dotnet test --solution "$SLN" --no-build --configuration Debug)
fi

step "[4/6] Checking formatting, linting, e2e types and translations of the Angular app" \
  "in src/UI, run: npm run format, then: npm run lint -- --fix. Correct by hand what is left."
(
  cd "$UI_DIR"
  npm run format:check
  npm run lint
  # The e2e specs and helpers type-check: Playwright only strips their types, and the app build does not read them.
  npx tsc --noEmit -p e2e/tsconfig.json
  # The artifact types generated from schema/ are current and the hand-written interfaces mirror them (ADR-0033).
  npm run schema:check
  # Every message translated, none stale or in the wrong area file (ADR-0026).
  npm run i18n:missing -- --strict
)

step "[5/6] Running Angular tests" \
  "each failed test is named above, with what it expected and what it got."
if [[ "$SKIP_TESTS" -eq 1 ]]; then
  skipped "--skip-tests"
else
  (
    cd "$UI_DIR"
    npm test -- --watch=false
    # The browser-test selection (e2e/affected.mjs): node's own test runner, no package.
    node --test e2e/affected-tests.mjs
    # The Cloudflare Worker's ranges and deep links (tools/host/cloudflare).
    node --test "$ROOT_DIR/tools/host/cloudflare/worker-tests.mjs"
  )
fi

step "[6/6] Running end-to-end tests (Playwright, production build)" \
  "each failed test is named above, with what it expected and what it got."
if [[ "$SKIP_TESTS" -eq 1 || "$SKIP_E2E" -eq 1 ]]; then
  skipped "--skip-tests or --skip-e2e"
else
  (
    cd "$UI_DIR"
    # The browser tests run on the production build, so it must be current.
    [[ "$BUILD" -eq 1 ]] || npm run build
    # Downloads Playwright's Chromium once (into the user's cache); later runs find it and do nothing.
    npx playwright install chromium
    # The tier (e2e/affected.mjs --run): smoke + affected, or every spec with --full. The response-time specs (project
    # "timing") run after the rest, one at a time, so the other workers' load does not decide their result. A passing
    # run records the data it ran on (test-results/e2e-data-stamp.json; --full also e2e-full-pass.json).
    if [[ "$FULL" -eq 1 ]]; then
      node e2e/affected.mjs --run --full
    else
      node e2e/affected.mjs --run --base "$BASE"
    fi
  )
fi

if [[ "$SKIP_TESTS" -eq 1 ]]; then
  finish "all checks passed. The tests were skipped (--skip-tests)."
elif [[ "$SKIP_E2E" -eq 1 ]]; then
  finish "all checks and tests passed. The browser tests were skipped (--skip-e2e)."
else
  finish "all checks and tests passed."
fi
