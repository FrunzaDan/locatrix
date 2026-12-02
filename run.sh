#!/usr/bin/env bash
# Starts the Angular dev server (http://localhost:4210) and opens the browser; Ctrl+C stops it.
# The app reads the published data in apps/web/public/data. If that data is missing, the .NET
# pipeline builds it first (this needs internet access the first time).
#   ./run.sh                  start with the published data
#   ./run.sh --rebuild-data   run the pipeline first, reusing downloads cached in data/raw
#   ./run.sh --refresh-data   run the pipeline first, downloading every source again
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLI_PROJ="$ROOT_DIR/platform/src/Locatrix.Cli"
UI_DIR="$ROOT_DIR/apps/web"
CATALOG="$UI_DIR/public/data/catalog.json"

DATA_MODE=""
for arg in "$@"; do
  case "$arg" in
    --rebuild-data) DATA_MODE="rebuild" ;;
    --refresh-data) DATA_MODE="refresh" ;;
    *)
      echo "Unknown option: $arg" >&2
      echo "Usage: $0 [--rebuild-data | --refresh-data]" >&2
      exit 1
      ;;
  esac
done

if [[ -z "$DATA_MODE" && ! -f "$CATALOG" ]]; then
  echo "    No published data found ($CATALOG), it will be built first."
  DATA_MODE="rebuild"
fi

echo "==> [1/3] Checking prerequisites"
required=(node npm)
[[ -n "$DATA_MODE" ]] && required+=(dotnet)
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

echo "==> [2/3] Preparing data"
if [[ -z "$DATA_MODE" ]]; then
  echo "    Using the published data in apps/web/public/data (--rebuild-data to update it)."
else
  pipeline_args=(build)
  [[ "$DATA_MODE" == "refresh" ]] && pipeline_args+=(--refresh)
  echo "    Running the data pipeline: ${pipeline_args[*]}"
  # A failed or stale dataset keeps its previously published version, so the app can still
  # start; the details are in apps/web/public/data/build-report.json (Data operations page).
  if ! (cd "$ROOT_DIR" && dotnet run --project "$CLI_PROJ" -- "${pipeline_args[@]}"); then
    if [[ ! -f "$CATALOG" ]]; then
      echo "The data pipeline failed and there is no published data to fall back on." >&2
      exit 1
    fi
    echo "    Warning: some datasets failed or are stale; see the Data operations page." >&2
  fi
fi

echo "==> [3/3] Starting Angular dev server and opening the browser (Ctrl+C stops it)..."
cd "$UI_DIR"
if [[ ! -d node_modules ]]; then
  echo "    node_modules not found, installing dependencies..."
  npm ci
fi
npm start -- --open
