#!/usr/bin/env bash
# Builds everything without checks or tests: restores and builds the .NET data pipeline
# (src/API/LocatrixApi; warnings are errors), installs the Angular app's dependencies and makes
# its production build (src/UI/dist). ./build-test.sh runs this, then every check and test.
# It does not run the pipeline: ./run.sh --rebuild-data does, ./run.sh --fetch-basemap the self-hosted
# basemap (data/basemap, never part of a build; ADR-0019). The published data (src/UI/public/data) is a
# versioned bundle outside git (ADR-0039): if it is missing and data-bundle.json has a url, step 4 fetches
# it (tools/data/fetch.sh checks its SHA-256). If only the place files (ADR-0037) are missing, step 4 builds
# them from the published data (`build --only places`, about a minute).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "$ROOT_DIR/scripts/common.sh"
SLN="$ROOT_DIR/src/API/LocatrixApi/Locatrix.slnx"
UI_DIR="$ROOT_DIR/src/UI"

if [[ "${1:-}" == -h || "${1:-}" == --help ]]; then
  echo "Usage: $0   (checks and tests: ./build-test.sh)"
  exit 0
fi
if [[ $# -gt 0 ]]; then
  echo "Unknown option: $1" >&2
  echo "Usage: $0   (checks and tests: ./build-test.sh)" >&2
  exit 1
fi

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

step "[1/5] Checking prerequisites"
need_dotnet_sdk
need_node_for_angular

step "[2/5] Restoring .NET solution" \
  "usually this is the internet connection: check it."
dotnet restore "$SLN"

step "[3/5] Building .NET solution" \
  "correct the errors listed above; warnings count as errors."
# Warnings fail the build (TreatWarningsAsErrors in src/API/LocatrixApi/Directory.Build.props).
dotnet build "$SLN" --no-restore --configuration Debug -warnaserror

step "[4/5] Published data (ADR-0039) and place files (ADR-0037)"
# The web build below copies public/data into dist, so it must be here first: fetched from the data bundle
# when missing (the pointer data-bundle.json pins its version and SHA-256). The place files are in the
# bundle; only if their folder is missing (deleted by hand) are they rebuilt here.
# By hand: tools/data/fetch.sh data-bundle.json; dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only places
POINTER="$ROOT_DIR/data-bundle.json"
if [[ ! -f "$UI_DIR/public/data/catalog.json" && -f "$POINTER" ]] && ! command -v jq >/dev/null 2>&1; then
  echo "    The data bundle needs jq (brew install jq) to be fetched (tools/data/fetch.sh)." >&2
fi
if [[ ! -f "$UI_DIR/public/data/catalog.json" && -f "$POINTER" ]] \
  && [[ -n "$(jq -r '.url // empty' "$POINTER" 2>/dev/null)" ]]; then
  echo "    No published data: fetching the bundle $(jq -r '.version' "$POINTER")."
  "$ROOT_DIR/tools/data/fetch.sh" "$POINTER"
fi
# Local data older or newer than the pinned bundle: said, never replaced.
"$ROOT_DIR/tools/data/check-version.sh" "$POINTER" "$UI_DIR/public/data"
if [[ -d "$UI_DIR/public/data/places" ]]; then
  echo "    Present (rebuild with: build --only places)."
elif [[ ! -f "$UI_DIR/public/data/catalog.json" ]]; then
  echo "    Skipped: no published data (./run.sh --rebuild-data runs the pipeline)."
else
  (cd "$ROOT_DIR" && dotnet run --project src/API/LocatrixApi/Locatrix.Cli --no-build -- build --only places)
fi

step "[5/5] Installing dependencies and building the Angular app" \
  "for a network error check the internet connection; otherwise correct the errors listed above."
(
  cd "$UI_DIR"
  remove_old_node_modules
  npm ci
  npm run build
)

finish "everything is built." "./run.sh starts the app, ./test.sh checks and tests it"
