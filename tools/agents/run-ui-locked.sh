#!/bin/zsh
# Runs a heavy web command (npm run build, the full npm test, e2e) in one clone while holding a machine-wide lock, so
# that only one runs at a time (8 GB RAM, eight agents). Waits for the lock, runs in <clone>/src/UI, releases it.
# Usage: run-ui-locked.sh <clone-root> <command...>   e.g.  run-ui-locked.sh $CLONE npm run build
# Set E2E_PORT to your own port before an e2e run.
set -u
CLONE=${1:?clone root}; shift
LOCK="${LOCATRIX_LOCK_DIR:-${TMPDIR:-/tmp}/locatrix-locks}/ui.lock"; mkdir -p "$(dirname "$LOCK")"
waited=0
while ! mkdir "$LOCK" 2>/dev/null; do
  holder=$(command cat "$LOCK/pid" 2>/dev/null || true)
  if [[ -n $holder ]] && ! kill -0 "$holder" 2>/dev/null; then
    echo "removing stale lock of pid $holder"; rm -rf "$LOCK"; continue
  fi
  if (( waited % 60 == 0 )); then echo "waiting for the UI lock (held by ${holder:-?}: $(command cat $LOCK/who 2>/dev/null))"; fi
  sleep 10; waited=$((waited + 10))
done
echo $$ > "$LOCK/pid"; echo "$CLONE $*" > "$LOCK/who"
trap 'rm -rf "$LOCK"' EXIT INT TERM
cd "$CLONE/src/UI" || exit 2
echo "UI lock taken after ${waited}s; running in $CLONE/src/UI: $*"
"$@"
