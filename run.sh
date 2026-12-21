#!/usr/bin/env bash
# Starts the Angular dev server and opens the browser; Ctrl+C stops it. Romanian by default
# (http://localhost:4212/ro/); each language has its own dev server and folder (ADR-0026).
# The app reads the published data in src/UI/public/data. If that data is missing, the .NET
# pipeline builds it first (this needs internet access the first time).
#   ./run.sh                  start with the published data, in Romanian (npm run start:ro)
#   ./run.sh --lang en        in English instead (http://localhost:4210/en/, npm start)
#   ./run.sh --lang all       both: English in the background, Romanian opened; the language switch
#                             then works (each dev server proxies the other's folder)
#   ./run.sh --rebuild-data   run the pipeline first, reusing downloads cached in data/raw
#   ./run.sh --refresh-data   run the pipeline first, downloading every source again
#   ./run.sh --fetch-basemap  download (or resume) the self-hosted basemap into data/basemap first
#                             (~0.9 GB, about a minute; ADR-0019). Without it the maps use the public fallback.
# Options combine, e.g. ./run.sh --lang en --fetch-basemap. The production layout (en/, ro/, one data/,
# root index.html) is served by `npm run build && npm run serve:dist` in src/UI (http://localhost:4213/).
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
UI_LANG="ro"
usage() {
  echo "Usage: $0 [--lang ro|en|all] [--rebuild-data | --refresh-data] [--fetch-basemap]" >&2
}
while [[ $# -gt 0 ]]; do
  case "$1" in
    --rebuild-data) DATA_MODE="rebuild" ;;
    --refresh-data) DATA_MODE="refresh" ;;
    --fetch-basemap) FETCH_BASEMAP=1 ;;
    --lang)
      UI_LANG="${2:-}"
      shift
      ;;
    --lang=*) UI_LANG="${1#--lang=}" ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
  shift
done
case "$UI_LANG" in
  en | ro | all) ;;
  *)
    echo "Unknown language: '$UI_LANG' (ro, en or all)" >&2
    usage
    exit 1
    ;;
esac

POINTER="$ROOT_DIR/data-bundle.json"
if [[ ! -f "$UI_DIR/public/data/catalog.json" && -f "$POINTER" ]] && ! command -v jq >/dev/null 2>&1; then
  echo "    The data bundle needs jq (brew install jq) to be fetched (tools/data/fetch.sh)." >&2
fi
if [[ -z "$DATA_MODE" && ! -f "$CATALOG" && -f "$POINTER" ]] \
  && [[ -n "$(jq -r '.url // empty' "$POINTER" 2>/dev/null)" ]]; then
  # The published data is a versioned bundle outside git (ADR-0039): fetch the pinned version.
  echo "    No published data found: fetching the bundle $(jq -r '.version' "$POINTER") (data-bundle.json)."
  "$ROOT_DIR/tools/data/fetch.sh" "$POINTER"
fi
# Local data older or newer than the pinned bundle: said, never replaced.
"$ROOT_DIR/tools/data/check-version.sh" "$POINTER" "$UI_DIR/public/data"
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
# Place files (ADR-0037) are committed with the data; if the folder is missing, build them (about a
# minute). A pipeline run above rebuilds them with the datasets.
if [[ -f "$CATALOG" && ! -d "$UI_DIR/public/data/places" ]]; then
  echo "    Building the place files (build --only places)."
  if ! (cd "$ROOT_DIR" && dotnet run --project "$CLI_PROJ" -- build --only places); then
    echo "    Warning: the place files could not be built; place pages will say so." >&2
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
BACKGROUND_PIDS=("$!")
trap 'kill "${BACKGROUND_PIDS[@]}" 2>/dev/null || true' EXIT

echo "==> [4/4] Starting Angular dev server and opening the browser (Ctrl+C stops it)..."
cd "$UI_DIR"
if [[ ! -d node_modules ]]; then
  echo "    node_modules not found, installing dependencies..."
  npm ci
fi
case "$UI_LANG" in
  en)
    echo "    English: http://localhost:4210/en/"
    npm start -- --open
    ;;
  all)
    echo "    English in the background: http://localhost:4210/en/; Romanian: http://localhost:4212/ro/"
    npm start &
    BACKGROUND_PIDS+=("$!")
    npm run start:ro -- --open
    ;;
  *)
    echo "    Romanian: http://localhost:4212/ro/"
    npm run start:ro -- --open
    ;;
esac
