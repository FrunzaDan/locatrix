#!/usr/bin/env bash
# What the owner's scheduled job runs (ADR-0039): [basemap], build --changed, pack. Prints the upload command and
# never runs it. Usage: tools/data/refresh.sh [--basemap] [--out <dir>] [--dry-run]
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cli=(dotnet run --project "$root/src/API/LocatrixApi/Locatrix.Cli" -c Release --)
basemap=0; dry=0; out="${TMPDIR:-/tmp}"

usage() { echo "Usage: refresh.sh [--basemap] [--out <dir>] [--dry-run]" >&2; }
while [[ $# -gt 0 ]]; do
  case "$1" in
    --basemap) basemap=1; shift ;;
    --dry-run) dry=1; shift ;;
    --out) [[ $# -ge 2 ]] || { usage; exit 2; }; out="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage; exit 2 ;;
  esac
done

run() { if [[ $dry -eq 1 ]]; then echo "[dry-run] $*"; else "$@"; fi; }

cd "$root"
[[ $basemap -eq 0 ]] || run "${cli[@]}" basemap
run "${cli[@]}" build --changed
run "$root/tools/data/pack.sh" --out "$out"

if [[ $dry -eq 1 ]]; then version="<version>"; file="locatrix-data-<version>.tar.zst"
else version="$(jq -r '.version' "$out/data-bundle.json")"; file="$(jq -r '.file' "$out/data-bundle.json")"; fi
echo
echo "Upload (not run; set \"url\" in data-bundle.json to the asset's download URL and commit the pointer):"
echo "  gh release create data-$version $out/$file $out/data-bundle.json"
