#!/usr/bin/env bash
# Quick checks for the inner loop (seconds, not the minutes of ./build-test.sh, which stays the full gate).
#   ./check.sh [web|dotnet] [--since <base-clone>] [paths…]
# Which files: the explicit paths; else the files that differ from --since <dir> (a base clone, compared with rsync -rcni,
# same excludes as tools/agents/merge-agent.sh); else the files changed vs git HEAD plus untracked ones. No stack given: both.
#   web:    prettier --check, eslint, tsc (app, spec, e2e) and the unit specs of the changed files (the .spec.ts beside each,
#           and changed specs), through `ng test --include`. Generated code and non-TS/HTML/SCSS files are left out.
#   dotnet: dotnet build -warnaserror (incremental), dotnet format --verify-no-changes --include <changed .cs>, and the tests
#           of the matching Locatrix.Tests folder (namespace filter), without the tests trait Category=PublishedData
#           (they read all ~1.1 GB of published files; ./build-test.sh runs them). A changed file outside every test
#           folder runs the whole suite minus that trait.
# Prints the time of every step; exits non-zero if any step failed. Does not use the e2e lock (no build, no browser).
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SLN="$ROOT/src/API/LocatrixApi/Locatrix.slnx"
TESTS_DIR="src/API/LocatrixApi/Locatrix.Tests"
UI="$ROOT/src/UI"

stacks=(); SINCE=""; PATHS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    web | dotnet) stacks+=("$1") ;;
    --since) SINCE="${2:?--since needs a directory}"; shift ;;
    -h | --help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "Unknown option: $1" >&2; exit 2 ;;
    *) PATHS+=("$1") ;;
  esac
  shift
done
[[ ${#stacks[@]} -eq 0 ]] && stacks=(web dotnet)

# Changed files, relative to the repo root, one per line.
changed_files() {
  local p rel
  if [[ ${#PATHS[@]} -gt 0 ]]; then
    for p in "${PATHS[@]}"; do
      rel="${p#./}"; [[ "$p" == /* ]] && rel="${p#"$ROOT"/}"
      echo "$rel"
    done
  elif [[ -n "$SINCE" ]]; then
    rsync -rcni --exclude=/src/UI/public/data/ --exclude=/data/ --exclude=/output/ --exclude=node_modules/ --exclude='node_modules.stale-*/' \
      --exclude=bin/ --exclude=obj/ --exclude=/src/UI/dist/ --exclude=.angular/ --exclude=/src/UI/test-results/ \
      --exclude=/src/UI/playwright-report/ --exclude=/src/UI/coverage/ --exclude=/src/UI/tmp/ --exclude=TestResults/ \
      --exclude=.DS_Store --exclude=/.git/ "$ROOT/" "${SINCE%/}/" |
      awk '/^>f/ { sub(/^[^ ]+ +/, ""); print }'
  else
    (cd "$ROOT" && { git diff --name-only HEAD; git ls-files --others --exclude-standard; }) | sort -u
  fi
}

FILES=()
while IFS= read -r f; do [[ -n "$f" && -f "$ROOT/$f" ]] && FILES+=("$f"); done < <(changed_files)
echo "==> ${#FILES[@]} changed file(s)"
[[ ${#FILES[@]} -gt 0 ]] && printf '    %s\n' "${FILES[@]}"

FAILED=0
step() { # step <label> <command…>: runs, prints the time, records a failure
  local label="$1"; shift
  local t0=$SECONDS
  echo "--> $label"
  "$@"
  local rc=$?
  echo "    $label: $((SECONDS - t0)) s$([[ $rc -ne 0 ]] && echo " FAILED (exit $rc)")"
  [[ $rc -ne 0 ]] && FAILED=1
  return 0
}

web_check() {
  local ui_files=() ts=() specs=() e2e=0 f rel spec
  for f in "${FILES[@]}"; do
    [[ "$f" == src/UI/* ]] || continue
    [[ "$f" == src/UI/src/app/interfaces/generated/* || "$f" == src/UI/public/* || "$f" == src/UI/src/locale/* ]] && continue
    rel="${f#src/UI/}"
    case "$rel" in
      src/*.ts | src/*.html | src/*.scss | e2e/*.ts) ui_files+=("$rel") ;;
      *) continue ;;
    esac
    [[ "$rel" == e2e/* ]] && e2e=1
    if [[ "$rel" == *.ts ]]; then
      ts+=("$rel")
      if [[ "$rel" == *.spec.ts ]]; then specs+=("$rel"); elif [[ "$rel" == src/* ]]; then
        spec="${rel%.ts}.spec.ts"; [[ -f "$UI/$spec" ]] && specs+=("$spec")
      fi
    elif [[ "$rel" == src/* ]]; then # html/scss: the component's spec
      spec="${rel%.*}.component.spec.ts"; spec2="${rel%.*}.spec.ts"
      [[ -f "$UI/$spec2" ]] && specs+=("$spec2") || { [[ -f "$UI/$spec" ]] && specs+=("$spec"); }
    fi
  done
  if [[ ${#ui_files[@]} -eq 0 ]]; then echo "==> web: nothing to check"; return; fi
  echo "==> web: ${#ui_files[@]} file(s), ${#specs[@]} spec(s)"
  cd "$UI" || return
  local sorted_specs=()
  while IFS= read -r s; do [[ -n "$s" ]] && sorted_specs+=("$s"); done < <(printf '%s\n' "${specs[@]+"${specs[@]}"}" | sort -u)
  step "prettier" npx prettier --check "${ui_files[@]}"
  local lintable=()
  for f in "${ui_files[@]}"; do [[ "$f" == *.scss ]] || lintable+=("$f"); done
  [[ ${#lintable[@]} -gt 0 ]] && step "eslint" npx eslint "${lintable[@]}"
  if [[ ${#ts[@]} -gt 0 ]]; then
    step "tsc (app)" npx tsc --noEmit -p tsconfig.app.json
    step "tsc (spec)" npx tsc --noEmit -p tsconfig.spec.json
    [[ $e2e -eq 1 ]] && step "tsc (e2e)" npx tsc --noEmit -p e2e/tsconfig.json
  fi
  if [[ ${#sorted_specs[@]} -gt 0 ]]; then
    local inc=() s
    for s in "${sorted_specs[@]}"; do inc+=(--include "${s#src/}"); done
    step "unit specs" npx ng test --watch=false "${inc[@]}"
  else
    echo "    no unit specs for these files"
  fi
  cd "$ROOT" || return
}

dotnet_check() {
  local cs=() ns=() whole=0 f rel sub
  for f in "${FILES[@]}"; do
    [[ "$f" == src/API/*.cs ]] || continue
    case "$f" in */obj/* | */bin/*) continue ;; esac
    cs+=("$f")
    rel="${f#src/API/LocatrixApi/}"; rel="${rel#*/}" # drop the project folder
    if [[ "$f" == $TESTS_DIR/* ]]; then rel="${f#"$TESTS_DIR"/}"; fi
    if [[ "$rel" == */* ]]; then
      sub="${rel%%/*}"
      if [[ -d "$ROOT/$TESTS_DIR/$sub" ]]; then ns+=("Locatrix.Tests.$sub*"); else whole=1; fi
    else
      whole=1
    fi
  done
  if [[ ${#cs[@]} -eq 0 ]]; then echo "==> dotnet: nothing to check"; return; fi
  echo "==> dotnet: ${#cs[@]} file(s)"
  cd "$ROOT" || return
  step "dotnet build" dotnet build "$SLN" --configuration Debug -warnaserror -v q --nologo
  step "dotnet format" dotnet format "$SLN" --verify-no-changes --no-restore --include "${cs[@]}"
  local filter=(--filter-not-trait "Category=PublishedData")
  if [[ $whole -eq 0 ]]; then
    while IFS= read -r n; do filter+=(--filter-namespace "$n"); done < <(printf '%s\n' "${ns[@]}" | sort -u)
    step "tests (${#ns[@]} namespace filter(s))" dotnet test --solution "$SLN" --no-build --configuration Debug "${filter[@]}"
  else
    step "tests (all but PublishedData)" dotnet test --solution "$SLN" --no-build --configuration Debug "${filter[@]}"
  fi
}

T0=$SECONDS
for s in "${stacks[@]}"; do
  case "$s" in web) web_check ;; dotnet) dotnet_check ;; esac
done
echo "==> check.sh: $((SECONDS - T0)) s, $([[ $FAILED -eq 0 ]] && echo OK || echo FAILED)"
exit $FAILED
