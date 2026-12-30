#!/bin/zsh
# Status of a wave: per clone, the files changed against <wave-dir>/base (same excludes as merge-agent.sh), and who holds
# which lock now.   Usage: wave-status.sh <wave-dir>
set -u
WAVE=${1:?wave dir}; WAVE=$(cd "$WAVE" && pwd)
[[ -d $WAVE/base ]] || { echo "no $WAVE/base" >&2; exit 2; }
EXCLUDES=(--exclude=/src/UI/public/data/ --exclude=/data/ --exclude=/output/ --exclude=node_modules/ --exclude='node_modules.stale-*/' --exclude=bin/ --exclude=obj/
  --exclude=/src/UI/dist/ --exclude=.angular/ --exclude=/src/UI/test-results/ --exclude=/src/UI/playwright-report/ --exclude=/src/UI/playwright-report-timing/
  --exclude=/src/UI/coverage/ --exclude=/src/UI/tmp/ --exclude=TestResults/ --exclude=.DS_Store --exclude=/.git/)
for d in "$WAVE"/*(/N); do
  n=${d:t}; [[ $n == base || $n == *-test ]] && continue
  # Only clones: an agent's own scratch folder (logs, notes) in the wave dir is not one and would list every file deleted.
  [[ -f $d/build-test.sh && -d $d/tools/agents ]] || continue
  files=("${(@f)$(rsync -rcni --delete "${EXCLUDES[@]}" "$d/" "$WAVE/base/" | awk '{ i=index($0," "); r=substr($0,i+1); sub(/^ +/,"",r); if (r !~ /\/$/ && ($1 ~ /^>f/ || $1=="*deleting")) print ($1=="*deleting" ? "deleted " : "") r }')}")
  [[ -z ${files[1]} ]] && files=()
  echo "$n: ${#files[@]} files changed"
  for f in $files; do echo "    $f"; done
done
LOCKS=${LOCATRIX_LOCK_DIR:-${TMPDIR:-/tmp}/locatrix-locks}
echo "locks ($LOCKS):"
any=0
for k in pipeline e2e; do
  l=$LOCKS/$k.lock; [[ -d $l ]] || continue
  any=1; pid=$(command cat "$l/pid" 2>/dev/null); age=$(( $(date +%s) - $(stat -f %m "$l") ))
  alive=dead; [[ -n $pid ]] && kill -0 "$pid" 2>/dev/null && alive=alive
  echo "  $k: pid ${pid:-?} ($alive), held ${age}s: $(command cat "$l/who" 2>/dev/null)"
done
(( any )) || echo "  none held"
