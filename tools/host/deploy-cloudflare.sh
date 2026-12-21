#!/usr/bin/env bash
# Builds the web app and publishes it to Cloudflare Workers static assets (tools/host/cloudflare; Documentation/Hosting.md).
#   tools/host/deploy-cloudflare.sh           the Worker "clar-preview" (a public address), then check-host.sh against it
#   tools/host/deploy-cloudflare.sh --live    the Worker "clar"
#   tools/host/deploy-cloudflare.sh --local   Cloudflare's runtime on this machine (http://localhost:4214); no account
# --no-build (with any of them): publish the last build as it is.
# Needs `npx wrangler@<version below> login` once and installed UI dependencies (./build.sh). The basemap is not published.
set -euo pipefail

# Pinned, not a dependency of the app: only this script uses it (MIT or Apache-2.0).
WRANGLER="wrangler@4.173.1"
export WRANGLER_SEND_METRICS=false

usage() { echo "usage: deploy-cloudflare.sh [--live | --local] [--no-build]" >&2; exit 2; }
target=preview build=1
for arg in "$@"; do
  case "$arg" in
    --live | --local) [ "$target" = preview ] || usage; target="${arg#--}" ;;
    --no-build) build="" ;;
    *) usage ;;
  esac
done

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
site=src/UI/dist/locatrix-web/browser
[ -f src/UI/public/data/catalog.json ] || { echo "No published data in src/UI/public/data (run ./build.sh)." >&2; exit 1; }
[ -z "$build" ] || (cd src/UI && npm run build)
[ -f "$site/index.html" ] && [ -f "$site/data/catalog.json" ] || { echo "No complete build in $site." >&2; exit 1; }
cp tools/host/samples/_headers "$site/_headers"

cd tools/host/cloudflare
case "$target" in
  local) exec npx --yes "$WRANGLER" dev --local --port 4214 ;;
  live) exec npx --yes "$WRANGLER" deploy ;;
esac

log="$(mktemp)"
trap 'rm -f "$log"' EXIT
npx --yes "$WRANGLER" deploy --name clar-preview 2>&1 | tee "$log"
url="$(grep -Eo 'https://clar-preview\.[A-Za-z0-9.-]+\.workers\.dev' "$log" | head -1 || true)"
[ -n "$url" ] || { echo "No workers.dev address in wrangler's answer." >&2; exit 1; }
"$root/tools/host/check-host.sh" "$url"
