#!/bin/zsh
# Makes the APFS clones for a wave: <wave-dir>/base and <wave-dir>/<agent> for each agent, all from this repo in one go
# (copy-on-write, so instant and nearly free; node_modules and data/raw included).
# Usage: wave-clone.sh <wave-dir> <agent[:port]…>   e.g.  wave-clone.sh $SCRATCH/wave13 K:4441 N:4442 D:4443
# Each agent's E2E_PORT comes from the plan's table; give it after a colon to have it printed with the clone (letters
# are reused across waves, so the script keeps no table of its own).
# Refuses below MIN_FREE_GB free disk (default 20) and never overwrites an existing clone.
set -u
WAVE=${1:?wave dir}; shift
(( $# > 0 )) || { echo "usage: wave-clone.sh <wave-dir> <agent…>" >&2; exit 2; }
REPO=$(cd "$(dirname "$0")/../.." && pwd)
MIN=${MIN_FREE_GB:-20}
mkdir -p "$WAVE" || exit 2
WAVE=$(cd "$WAVE" && pwd)
free_kb=$(df -k "$WAVE" | awk 'NR==2 {print $4}')
free_gb=$(( free_kb / 1024 / 1024 ))
echo "free disk: ${free_gb} GB (minimum ${MIN} GB)"
(( free_gb >= MIN )) || { echo "refusing: less than ${MIN} GB free" >&2; exit 1; }
names=(base)
typeset -A ports
for arg in "$@"; do
  names+=("${arg%%:*}")
  [[ $arg == *:* ]] && ports[${arg%%:*}]=${arg#*:}
done
for n in $names; do
  [[ -e $WAVE/$n ]] && { echo "refusing: $WAVE/$n already exists" >&2; exit 1; }
done
SECONDS=0
for n in $names; do
  cp -cR "$REPO" "$WAVE/$n" || { echo "clone of $n failed" >&2; exit 1; }
done
for n in $names; do
  if [[ $n == base ]]; then
    echo "$WAVE/base   (unchanged base; read-only)"
  else
    echo "$WAVE/$n   E2E_PORT=${ports[$n]:-see the plan's table}"
  fi
done
echo "cloned $(( ${#names} - 1 )) agents + base in ${SECONDS}s"
