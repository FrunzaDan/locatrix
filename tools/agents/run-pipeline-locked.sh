#!/bin/zsh
# Runs the Locatrix pipeline CLI in one clone while holding a machine-wide lock, so that only one pipeline runs at a
# time (the machine has 8 GB of RAM; a pipeline peaks at ~3 GB). Waits for the lock, then runs, then releases it.
# Usage: run-pipeline-locked.sh <clone-root> <cli args...>     e.g.  run-pipeline-locked.sh $CLONE build --only a,b
set -u
CLONE=${1:?clone root}; shift
LOCK="${LOCATRIX_LOCK_DIR:-${TMPDIR:-/tmp}/locatrix-locks}/pipeline.lock"; mkdir -p "$(dirname "$LOCK")"
waited=0
while ! mkdir "$LOCK" 2>/dev/null; do
  holder=$(command cat "$LOCK/pid" 2>/dev/null || true)
  if [[ -n $holder ]] && ! kill -0 "$holder" 2>/dev/null; then
    echo "removing stale lock of pid $holder"; rm -rf "$LOCK"; continue
  fi
  if (( waited % 60 == 0 )); then echo "waiting for the pipeline lock (held by ${holder:-?}: $(command cat $LOCK/who 2>/dev/null))"; fi
  sleep 10; waited=$((waited + 10))
done
echo $$ > "$LOCK/pid"; echo "$CLONE $*" > "$LOCK/who"
trap 'rm -rf "$LOCK"' EXIT INT TERM
cd "$CLONE" || exit 2
echo "lock taken after ${waited}s; running in $CLONE: $*"
dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- "$@"
