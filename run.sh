#!/usr/bin/env bash
# Starts the Angular dev server (http://localhost:4210) and opens the browser; Ctrl+C stops it.
# The app reads the published data in src/UI/public/data. If that data is missing, the .NET
# pipeline builds it first (this needs internet access the first time).
#   ./run.sh                  start with the published data
#   ./run.sh --rebuild-data   run the pipeline first, reusing downloads cached in data/raw
#   ./run.sh --refresh-data   run the pipeline first, downloading every source again
#   ./run.sh --fetch-basemap  download (or resume) the self-hosted basemap into data/basemap first
#                             (~0.9 GB, about a minute; ADR-0019). Without it the maps use the public fallback.
# A small static server (src/UI/scripts/basemap-server.mjs) serves data/basemap on BASEMAP_PORT (4211);
# ng serve proxies /basemap to it (src/UI/proxy.conf.mjs), so the archive is never copied into a build.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLI_PROJ="$ROOT_DIR/src/API/LocatrixApi/Locatrix.Cli"
UI_DIR="$ROOT_DIR/src/UI"
CATALOG="$UI_DIR/public/data/catalog.json"
BASEMAP_DIR="$ROOT_DIR/data/basemap"
BASEMAP_PORT="${BASEMAP_PORT:-4211}"

DATA_MODE=""
FETCH_BASEMAP=""
for arg in "$@"; do
  case "$arg" in
    --rebuild-data) DATA_MODE="rebuild" ;;
    --refresh-data) DATA_MODE="refresh" ;;
    --fetch-basemap) FETCH_BASEMAP=1 ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: $0 [--rebuild-data | --refresh-data] [--fetch-basemap]" >&2
      exit 1
      ;;
  esac
done

if [[ -z "$DATA_MODE" && ! -f "$CATALOG" ]]; then
  echo "    No published data found ($CATALOG), it will be built first."
  DATA_MODE="rebuild"
fi

echo "==> [1/4] Checking prerequisites"
required=(node npm)
[[ -n "$DATA_MODE" || -n "$FETCH_BASEMAP" ]] && required+=(dotnet)
missing=()
for cmd in "${required[@]}"; do
  command -v "$cmd" >/dev/null 2>&1 || missing+=("$cmd")
done
if [[ ${#missing[@]} -gt 0 ]]; then
  echo "Missing required tool(s): ${missing[*]}" >&2
  echo "  - Node.js (includes npm): https://nodejs.org/" >&2
  echo "  - .NET 10 SDK (only to build the data): https://dotnet.microsoft.com/download" >&2
  exit 1
fi

echo "==> [2/4] Preparing data"
if [[ -z "$DATA_MODE" ]]; then
  echo "    Using the published data in src/UI/public/data (--rebuild-data to update it)."
else
  pipeline_args=(build)
  [[ "$DATA_MODE" == "refresh" ]] && pipeline_args+=(--refresh)
  echo "    Running the data pipeline: ${pipeline_args[*]}"
  # A failed or stale dataset keeps its previously published version, so the app can still
  # start; the details are in src/UI/public/data/build-report.json (Data operations page).
  if ! (cd "$ROOT_DIR" && dotnet run --project "$CLI_PROJ" -- "${pipeline_args[@]}"); then
    if [[ ! -f "$CATALOG" ]]; then
      echo "The data pipeline failed and there is no published data to fall back on." >&2
      exit 1
    fi
    echo "    Warning: some datasets failed or are stale; see the Data operations page." >&2
  fi
fi

echo "==> [3/4] Basemap"
if [[ -n "$FETCH_BASEMAP" ]]; then
  echo "    Extracting the basemap (resumes a partial download)"
  (cd "$ROOT_DIR" && dotnet run --project "$CLI_PROJ" -- basemap)
fi
if [[ -f "$BASEMAP_DIR/basemap.pmtiles" ]]; then
  echo "    Serving data/basemap on http://localhost:$BASEMAP_PORT (the app reads it as /basemap)."
else
  echo "    No self-hosted basemap in data/basemap (./run.sh --fetch-basemap); the maps use the public fallback."
fi
node "$UI_DIR/scripts/basemap-server.mjs" "$BASEMAP_DIR" "$BASEMAP_PORT" &
BASEMAP_PID=$!
trap 'kill "$BASEMAP_PID" 2>/dev/null || true' EXIT

echo "==> [4/4] Starting Angular dev server and opening the browser (Ctrl+C stops it)..."
cd "$UI_DIR"
if [[ ! -d node_modules ]]; then
  echo "    node_modules not found, installing dependencies..."
  npm ci
fi
npm start -- --open
