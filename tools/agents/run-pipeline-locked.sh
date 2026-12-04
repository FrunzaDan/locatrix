#!/bin/zsh
# Kept for older plans: run-pipeline-locked.sh <clone> <cli args…>  ==  run-locked.sh pipeline <clone> <cli args…>
exec "$(dirname "$0")/run-locked.sh" pipeline "$@"
