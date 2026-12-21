#!/usr/bin/env bash
# Says when the local data is not the version data-bundle.json pins (ADR-0039). Prints one line or nothing, changes
# nothing and always exits 0. Usage: tools/data/check-version.sh <pointer.json> <data dir>
set -uo pipefail

pointer="${1:-}"; data="${2:-}"
[[ -f "$pointer" && -f "$data/build-report.json" ]] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
pinned="$(jq -r '.generatedAt // empty' "$pointer" 2>/dev/null | cut -c1-19)"
have="$(jq -r '.generatedAt // empty' "$data/build-report.json" 2>/dev/null | cut -c1-19)"
[[ -n "$pinned" && -n "$have" && "$pinned" != "$have" ]] || exit 0
# Both are ISO 8601 in UTC, so they sort as text.
if [[ "$have" < "$pinned" ]]; then
  echo "    Warning: the local data ($have) is older than the pinned bundle ($pinned). To get the pinned one (replaces" \
    "the local data): tools/data/fetch.sh data-bundle.json --replace"
else
  echo "    Note: the local data ($have) is newer than the pinned bundle ($pinned)."
fi
