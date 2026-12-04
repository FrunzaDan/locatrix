#!/bin/zsh
# Three-way merge of one agent clone into the real tree.
# Usage: merge-agent.sh <agent-clone> [base-clone]   (base defaults to $WAVE/base)
# For every source file the agent changed relative to the base clone:
#   real == base  -> take the agent's file
#   otherwise     -> git merge-file (real, base, agent); conflicts are written with markers and listed.
# Generated data and build outputs are skipped.
set -u
REAL=${REAL:-$(cd "$(dirname "$0")/../.." && pwd)}
AGENT=${1:?agent clone}
BASE=${2:-$(dirname "$AGENT")/base}
EXCLUDES=(--exclude=/src/UI/public/data/ --exclude=/data/ --exclude=node_modules/ --exclude=bin/ --exclude=obj/
  --exclude=/src/UI/dist/ --exclude=.angular/ --exclude=/src/UI/test-results/ --exclude=/src/UI/playwright-report/
  --exclude=/src/UI/coverage/ --exclude=/src/UI/tmp/ --exclude=TestResults/ --exclude=.DS_Store --exclude=/.git/)

changed=0; conflicts=(); deleted=()
rsync -rcni --delete "${EXCLUDES[@]}" "$AGENT/" "$BASE/" | while IFS= read -r line; do
  item=${line%% *}; rel=${line#* }
  if [[ $item == '*deleting' ]]; then
    [[ $rel == */ ]] && continue
    if [[ -f $REAL/$rel ]] && cmp -s "$REAL/$rel" "$BASE/$rel"; then rm "$REAL/$rel"; echo "deleted  $rel"
    else echo "DELETE?  $rel (agent deleted it, real tree changed it)"; fi
    continue
  fi
  [[ $item != '>f'* ]] && continue
  changed=$((changed+1))
  if [[ ! -f $BASE/$rel ]]; then
    if [[ -f $REAL/$rel ]] && ! cmp -s "$REAL/$rel" "$AGENT/$rel"; then echo "CONFLICT new file exists in real: $rel"; continue; fi
    mkdir -p "$(dirname "$REAL/$rel")"; cp "$AGENT/$rel" "$REAL/$rel"; echo "new      $rel"
  elif [[ ! -f $REAL/$rel ]] || cmp -s "$REAL/$rel" "$BASE/$rel"; then
    mkdir -p "$(dirname "$REAL/$rel")"; cp "$AGENT/$rel" "$REAL/$rel"; echo "taken    $rel"
  else
    if git merge-file -L real -L base -L agent "$REAL/$rel" "$BASE/$rel" "$AGENT/$rel"; then echo "merged   $rel"
    else echo "CONFLICT $rel (markers written)"; fi
  fi
done
