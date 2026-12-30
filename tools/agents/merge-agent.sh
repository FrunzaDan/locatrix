#!/bin/zsh
# Three-way merge of one agent clone into the real tree.
# Usage: merge-agent.sh <agent-clone> [base-clone]   (base defaults to <agent dir>/base)
# For every source file the agent changed relative to the base clone:
#   real == base  -> take the agent's file
#   otherwise     -> git merge-file (real, base, agent); conflicts are written with markers and listed.
# Skipped: published data, data/raw, build outputs, and the generated files (schema/*.json and
# src/UI/src/app/interfaces/generated/artifacts.ts), which are regenerated, never merged. After the merge, if a generated
# file or a Locatrix.Domain file changed (and there are no conflicts), the regeneration runs: Locatrix.Cli -- schema, then
# npm run schema:types. Env: REAL (target tree, default this repo), NO_REGEN=1 (only print what would be regenerated).
set -u
REAL=${REAL:-$(cd "$(dirname "$0")/../.." && pwd)}
AGENT=${1:?agent clone}
BASE=${2:-$(dirname "$AGENT")/base}
# Run it from the real repo's tools/agents: a copy inside a clone would default REAL to that clone.
[[ $(cd "$REAL" && pwd -P) == $(cd "$AGENT" && pwd -P) ]] && { echo "refusing: REAL is the agent clone itself ($REAL); run the real repo's copy or set REAL" >&2; exit 2; }
EXCLUDES=(--exclude=/src/UI/public/data/ --exclude=/data/ --exclude=/output/ --exclude=node_modules/ --exclude='node_modules.stale-*/' --exclude=bin/ --exclude=obj/
  --exclude=/src/UI/dist/ --exclude=.angular/ --exclude=/src/UI/test-results/ --exclude=/src/UI/playwright-report/ --exclude=/src/UI/playwright-report-timing/
  --exclude=/src/UI/coverage/ --exclude=/src/UI/tmp/ --exclude=TestResults/ --exclude=.DS_Store --exclude=/.git/)
GENERATED_UI=src/UI/src/app/interfaces/generated/artifacts.ts

taken=0; merged=0; new=0; deleted=0; skipped=0; regen=0; conflicts=()
while IFS= read -r line; do
  item=${line%% *}; rel=${line#* }; rel=${rel#"${rel%%[! ]*}"}
  [[ $rel == */ ]] && continue
  if [[ $rel == schema/*.json || $rel == $GENERATED_UI ]]; then skipped=$((skipped+1)); regen=1; echo "generated $rel (skipped, regenerated below)"; continue; fi
  [[ $rel == src/API/LocatrixApi/Locatrix.Domain/*.cs ]] && regen=1
  if [[ $item == '*deleting' ]]; then
    if [[ -f $REAL/$rel ]] && cmp -s "$REAL/$rel" "$BASE/$rel"; then rm "$REAL/$rel"; deleted=$((deleted+1)); echo "deleted  $rel"
    else conflicts+=("$rel (agent deleted it, real tree changed it)"); echo "DELETE?  $rel (agent deleted it, real tree changed it)"; fi
    continue
  fi
  [[ $item != '>f'* ]] && continue
  if [[ ! -f $BASE/$rel ]]; then
    if [[ -f $REAL/$rel ]] && ! cmp -s "$REAL/$rel" "$AGENT/$rel"; then conflicts+=("$rel (new file exists in real)"); echo "CONFLICT new file exists in real: $rel"; continue; fi
    mkdir -p "$(dirname "$REAL/$rel")"; cp "$AGENT/$rel" "$REAL/$rel"; new=$((new+1)); echo "new      $rel"
  elif [[ ! -f $REAL/$rel ]] || cmp -s "$REAL/$rel" "$BASE/$rel"; then
    mkdir -p "$(dirname "$REAL/$rel")"; cp "$AGENT/$rel" "$REAL/$rel"; taken=$((taken+1)); echo "taken    $rel"
  else
    if git merge-file -L real -L base -L agent "$REAL/$rel" "$BASE/$rel" "$AGENT/$rel"; then merged=$((merged+1)); echo "merged   $rel"
    else conflicts+=("$rel (markers written)"); echo "CONFLICT $rel (markers written)"; fi
  fi
done < <(rsync -rcni --delete "${EXCLUDES[@]}" "$AGENT/" "$BASE/")

echo "----"
if (( regen )); then
  if (( ${#conflicts[@]} )); then
    echo "REGENERATE after resolving the conflicts: dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema; (cd src/UI && npm run schema:types)"
  elif [[ -n ${NO_REGEN:-} ]]; then
    echo "regeneration needed (NO_REGEN set, not run): Locatrix.Cli -- schema, then npm run schema:types in src/UI"
  else
    echo "regenerating schema/*.json and $GENERATED_UI in $REAL"
    (cd "$REAL" && dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema && cd src/UI && npm run schema:types) \
      && echo "regenerated" || { echo "REGENERATION FAILED"; conflicts+=("regeneration failed"); }
  fi
fi
echo "summary: taken $taken, merged $merged, new $new, deleted $deleted, generated-skipped $skipped, conflicts ${#conflicts[@]}"
for c in "${conflicts[@]}"; do echo "  CONFLICT: $c"; done
exit $(( ${#conflicts[@]} > 0 ))
