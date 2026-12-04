#!/usr/bin/env bash
# Builds everything without checks or tests: restores and builds the .NET data pipeline
# (src/API/LocatrixApi; warnings are errors), installs the Angular app's dependencies and makes
# its production build (src/UI/dist). ./build-test.sh runs this, then every check and test.
# It does not download data: ./run.sh --rebuild-data runs the pipeline, ./run.sh --fetch-basemap
# the self-hosted basemap (data/basemap, never part of a build; ADR-0019). The one exception: if the place
# files (src/UI/public/data/places, ADR-0037; committed like the rest of public/data) are missing, this
# builds them from the published data (`build --only places`, about a minute; it reads the geography
# register from data/raw and fetches it once if that cache is empty).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SLN="$ROOT_DIR/src/API/LocatrixApi/Locatrix.slnx"
UI_DIR="$ROOT_DIR/src/UI"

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

echo "==> [1/5] Checking prerequisites"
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

echo "==> [2/5] Restoring .NET solution"
dotnet restore "$SLN"

echo "==> [3/5] Building .NET solution"
# Warnings fail the build (TreatWarningsAsErrors in src/API/LocatrixApi/Directory.Build.props).
dotnet build "$SLN" --no-restore --configuration Debug -warnaserror

echo "==> [4/5] Place files (ADR-0037)"
# Committed with the rest of public/data; every pipeline run rebuilds them. Only if the folder is missing
# (deleted by hand) are they rebuilt here, because the web build below copies public/data into dist.
# By hand: dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only places
if [[ -d "$UI_DIR/public/data/places" ]]; then
  echo "    Present (rebuild with: build --only places)."
elif [[ ! -f "$UI_DIR/public/data/catalog.json" ]]; then
  echo "    Skipped: no published data (./run.sh --rebuild-data runs the pipeline)."
else
  (cd "$ROOT_DIR" && dotnet run --project src/API/LocatrixApi/Locatrix.Cli --no-build -- build --only places)
fi

echo "==> [5/5] Installing dependencies and building the Angular app"
(
  cd "$UI_DIR"
  remove_old_node_modules
  npm ci
  npm run build
)

echo "==> Build complete."
