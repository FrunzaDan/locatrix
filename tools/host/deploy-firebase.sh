#!/usr/bin/env bash
# Builds the web app and publishes it to Firebase Hosting (firebase.json; Documentation/Hosting.md).
#   tools/host/deploy-firebase.sh <project-id>          preview channel (7 days), then check-host.sh against it
#   tools/host/deploy-firebase.sh <project-id> --live   the project's live site
# Needs `firebase login` once, jq, and installed UI dependencies (./build.sh). The basemap is not published.
set -euo pipefail

usage() { echo "usage: deploy-firebase.sh <project-id> [--live]" >&2; exit 2; }
[ $# -ge 1 ] && [ $# -le 2 ] || usage
project="$1" live=""
case "${project}" in -*) usage ;; esac
if [ $# -eq 2 ]; then
  [ "$2" = --live ] || usage
  live=1
fi
for cmd in firebase jq npm; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Missing required tool: $cmd" >&2; exit 1; }
done

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
[ -f src/UI/public/data/catalog.json ] || { echo "No published data in src/UI/public/data (run ./build.sh)." >&2; exit 1; }
(cd src/UI && npm run build)

if [ -n "$live" ]; then
  firebase deploy --only hosting --project "$project"
  exit
fi

# --no-authorized-domains: leave the project's Firebase Auth settings alone.
result="$(firebase hosting:channel:deploy preview --project "$project" --no-authorized-domains --json)" || {
  echo "$result" >&2
  exit 1
}
url="$(printf '%s' "$result" | jq -r '[.result[].url][0] // empty')"
[ -n "$url" ] || { echo "No preview URL in the Firebase answer:" >&2; echo "$result" >&2; exit 1; }
echo "Preview: $url"
tools/host/check-host.sh "$url"
