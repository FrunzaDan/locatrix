#!/bin/zsh
# Makes the APFS clones for a wave: <wave-dir>/base and <wave-dir>/<agent> for each agent, all from this repo in one go
# (copy-on-write, so instant and nearly free; node_modules and data/raw included).
# Usage: wave-clone.sh <wave-dir> <agent…>       e.g.  wave-clone.sh $SCRATCH/wave12 K N D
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
names=(base "$@")
for n in $names; do
  [[ -e $WAVE/$n ]] && { echo "refusing: $WAVE/$n already exists" >&2; exit 1; }
done
SECONDS=0
for n in $names; do
  cp -cR "$REPO" "$WAVE/$n" || { echo "clone of $n failed" >&2; exit 1; }
done
for n in $names; do
  case $n in
    base) echo "$WAVE/base   (unchanged base; read-only)" ;;
    K) echo "$WAVE/$n   E2E_PORT=4411" ;; N) echo "$WAVE/$n   E2E_PORT=4412" ;; D) echo "$WAVE/$n   E2E_PORT=4413" ;;
    C) echo "$WAVE/$n   E2E_PORT=4414" ;; T) echo "$WAVE/$n   E2E_PORT=4415" ;;
    # Wave 11 (plan 04f).
    R) echo "$WAVE/$n   E2E_PORT=4421" ;; H) echo "$WAVE/$n   E2E_PORT=4422" ;; W) echo "$WAVE/$n   E2E_PORT=4423" ;;
    P) echo "$WAVE/$n   E2E_PORT=4424" ;; E) echo "$WAVE/$n   E2E_PORT=4425" ;; Q) echo "$WAVE/$n   E2E_PORT=4426" ;;
    B) echo "$WAVE/$n   E2E_PORT=4427" ;;
    *) echo "$WAVE/$n   E2E_PORT=choose a free one (4420 and up)" ;;
  esac
done
echo "cloned $# agents + base in ${SECONDS}s"
