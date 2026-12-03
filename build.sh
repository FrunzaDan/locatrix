#!/usr/bin/env bash
# Builds everything without checks or tests: restores and builds the .NET data pipeline
# (src/API/LocatrixApi; warnings are errors), installs the Angular app's dependencies and makes
# its production build (src/UI/dist). ./build-test.sh runs this, then every check and test.
# It does not download data: ./run.sh --rebuild-data runs the pipeline, ./run.sh --fetch-basemap
# the self-hosted basemap (data/basemap, never part of a build; ADR-0019).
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

echo "==> [1/4] Checking prerequisites"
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

echo "==> [2/4] Restoring .NET solution"
dotnet restore "$SLN"

echo "==> [3/4] Building .NET solution"
# Warnings fail the build (TreatWarningsAsErrors in src/API/LocatrixApi/Directory.Build.props).
dotnet build "$SLN" --no-restore --configuration Debug -warnaserror

echo "==> [4/4] Installing dependencies and building the Angular app"
(
  cd "$UI_DIR"
  remove_old_node_modules
  npm ci
  npm run build
)

echo "==> Build complete."
