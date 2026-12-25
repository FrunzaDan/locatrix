#!/bin/zsh
# Runs a heavy command (dotnet build / dotnet test / dotnet format) when one of two machine-wide slots is free.
#   dotnet-queued.sh <command…>   e.g. dotnet-queued.sh dotnet build src/API/LocatrixApi/Locatrix.slnx -m:1
# Run it in the foreground and wait for it; never start a second build in the same clone while one runs.
# Locks: mkdir dirs <LOCATRIX_LOCK_DIR or $TMPDIR/locatrix-locks>/{dotnet1,dotnet2}.lock, as in run-locked.sh.
set -u
LOCKS=${LOCATRIX_LOCK_DIR:-${TMPDIR:-/tmp}/locatrix-locks}; mkdir -p "$LOCKS"
SECONDS=0; next=0; got=
while [[ -z $got ]]; do
  for slot in dotnet1 dotnet2; do
    L=$LOCKS/$slot.lock
    if mkdir "$L" 2>/dev/null; then got=$L; break; fi
    holder=$(command cat "$L/pid" 2>/dev/null || true)
    if [[ -n $holder ]] && ! kill -0 "$holder" 2>/dev/null; then rm -rf "$L"; fi
    if [[ -z $holder && -d $L ]] && (( $(date +%s) - $(stat -f %m "$L") > 30 )); then rm -rf "$L"; fi
  done
  [[ -n $got ]] && break
  if (( SECONDS >= next )); then echo "waiting for a dotnet slot (${SECONDS}s)"; next=$((next + 60)); fi
  sleep 3
done
echo $$ > "$got/pid"; echo "$PWD $*" > "$got/who"
trap 'rm -rf "$got"' EXIT
(( SECONDS > 3 )) && echo "got a dotnet slot after ${SECONDS}s"
"$@"
