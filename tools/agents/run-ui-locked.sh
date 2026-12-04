#!/bin/zsh
# Kept for older plans: run-ui-locked.sh <clone> <command…>  ==  run-locked.sh e2e <clone> <command…>  (in <clone>/src/UI)
exec "$(dirname "$0")/run-locked.sh" e2e "$@"
