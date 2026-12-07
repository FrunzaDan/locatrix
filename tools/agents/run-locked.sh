#!/bin/zsh
# Runs a heavy command in one clone while holding a machine-wide lock (8 GB RAM: one pipeline, one web build/e2e at a
# time). Waits for the lock, runs, releases it, exits with the command's exit code.
#   run-locked.sh pipeline <clone> <cli args…>   dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- <args…>  (in <clone>)
#   run-locked.sh e2e <clone> <command…>         <command…> in <clone>/src/UI (npm run build, npm run e2e); set E2E_PORT
# Locks: mkdir dirs <LOCATRIX_LOCK_DIR or $TMPDIR/locatrix-locks>/{pipeline,e2e}.lock holding `pid` and `who`.
# A lock whose pid is dead is removed. The wait is reported every minute; the waited seconds when the lock is taken.
# The two kinds also exclude each other (wave 22: an e2e run beside a pipeline swapped 9 GB and stalled the flood
# analysis): an e2e run starts only while no pipeline lock is held, and a pipeline waits while an e2e run is running
# (`e2e.lock/running`). An e2e run waiting for a pipeline does not block it. LOCATRIX_EXCLUSIVE=0 turns this off.
set -u
KIND=${1:?pipeline|e2e}; CLONE=${2:?clone root}; shift 2
(( $# > 0 )) || [[ $KIND == pipeline ]] || { echo "no command given" >&2; exit 2; }
case $KIND in
  pipeline) DIR=$CLONE; CMD=(dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- "$@") ;;
  e2e)      DIR=$CLONE/src/UI; CMD=("$@") ;;
  *) echo "kind must be pipeline or e2e" >&2; exit 2 ;;
esac
[[ -d $DIR ]] || { echo "no such directory: $DIR" >&2; exit 2; }
LOCKS=${LOCATRIX_LOCK_DIR:-${TMPDIR:-/tmp}/locatrix-locks}; mkdir -p "$LOCKS"
LOCK=$LOCKS/$KIND.lock
SECONDS=0; next=0
while ! mkdir "$LOCK" 2>/dev/null; do
  holder=$(command cat "$LOCK/pid" 2>/dev/null || true)
  if [[ -n $holder ]] && ! kill -0 "$holder" 2>/dev/null; then
    echo "removing stale $KIND lock of pid $holder"; rm -rf "$LOCK"; continue
  fi
  if [[ -z $holder ]] && [[ -d $LOCK ]] && (( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s) > 30 )); then
    echo "removing stale $KIND lock without a pid"; rm -rf "$LOCK"; continue
  fi
  if (( SECONDS >= next )); then
    echo "waiting for the $KIND lock (${SECONDS}s so far; held by ${holder:-?}: $(command cat "$LOCK/who" 2>/dev/null))"
    next=$((next + 60))
  fi
  sleep 2
done
echo $$ > "$LOCK/pid"; echo "$CLONE ${CMD[*]}" > "$LOCK/who"
child=
cleanup() { rm -rf "$LOCK"; }
trap cleanup EXIT
alive() { [[ -d $1 ]] && kill -0 "$(command cat "$1/pid" 2>/dev/null || echo 0)" 2>/dev/null; }
if [[ ${LOCATRIX_EXCLUSIVE:-1} != 0 ]]; then
  next=0
  if [[ $KIND == e2e ]]; then
    # Mark running first, then look: a pipeline taking its lock meanwhile sees the mark and waits.
    while touch "$LOCK/running" && alive "$LOCKS/pipeline.lock"; do
      rm -f "$LOCK/running"
      if (( SECONDS >= next )); then
        echo "waiting for the running pipeline (${SECONDS}s so far: $(command cat "$LOCKS/pipeline.lock/who" 2>/dev/null))"
        next=$((next + 60))
      fi
      sleep 5
    done
  else
    while [[ -e $LOCKS/e2e.lock/running ]] && alive "$LOCKS/e2e.lock"; do
      if (( SECONDS >= next )); then
        echo "waiting for the running e2e (${SECONDS}s so far: $(command cat "$LOCKS/e2e.lock/who" 2>/dev/null))"
        next=$((next + 60))
      fi
      sleep 2
    done
  fi
fi
stop() { [[ -n $child ]] && kill "$child" 2>/dev/null; cleanup; exit "$1"; }
trap 'stop 130' INT
trap 'stop 143' TERM
echo "$KIND lock taken after ${SECONDS}s; running in $DIR: ${CMD[*]}"
cd "$DIR" || exit 2
"${CMD[@]}" &
child=$!
wait $child
rc=$?
child=
exit $rc
