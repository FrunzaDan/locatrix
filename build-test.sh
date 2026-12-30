#!/usr/bin/env bash
# The full check: builds everything (./build.sh), then runs every check and test (./test.sh).
# Options: --skip-tests, --skip-e2e, --full or --base <git ref> (which browser tests run; see test.sh); -h, --help.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# test.sh checks the options first, then runs build.sh because of --build.
exec "$ROOT_DIR/test.sh" --build "$@"
