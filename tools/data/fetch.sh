#!/usr/bin/env bash
# Fetch the data bundle named by a pointer and swap it in as src/UI/public/data (ADR-0039).
# Usage: tools/data/fetch.sh <pointer.json> [--from <archive path or URL>] [--replace] [--target <dir>]
# Exit codes: 0 ok, 1 failure, 2 usage, 3 SHA-256 mismatch (the file name is printed), 4 target not empty.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
target="$root/src/UI/public/data"
pointer=""; from=""; replace=0

usage() { echo "Usage: fetch.sh <pointer.json> [--from <archive path or URL>] [--replace] [--target <dir>]" >&2; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --from) [[ $# -ge 2 ]] || { usage; exit 2; }; from="$2"; shift 2 ;;
    --target) [[ $# -ge 2 ]] || { usage; exit 2; }; target="$2"; shift 2 ;;
    --replace) replace=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) usage; exit 2 ;;
    *) [[ -z "$pointer" ]] || { usage; exit 2; }; pointer="$1"; shift ;;
  esac
done
[[ -n "$pointer" && -f "$pointer" ]] || { usage; echo "fetch.sh: pointer file not found" >&2; exit 2; }

file="$(jq -r '.file' "$pointer")"; sha="$(jq -r '.sha256' "$pointer")"
files="$(jq -r '.files' "$pointer")"; url="$(jq -r '.url // empty' "$pointer")"
[[ -n "$from" ]] || from="$url"
[[ -n "$from" ]] || { echo "fetch.sh: no --from and the pointer's url is null" >&2; exit 2; }

target="$(mkdir -p "$(dirname "$target")" && cd "$(dirname "$target")" && pwd)/$(basename "$target")"
if [[ -d "$target" && -n "$(ls -A "$target" 2>/dev/null)" && $replace -eq 0 ]]; then
  echo "fetch.sh: $target is not empty; use --replace to swap it" >&2; exit 4
fi

parent="$(dirname "$target")"
work="$(mktemp -d "$parent/.data-fetch.XXXXXX")"
trap 'rm -rf "$work"' EXIT

archive="$work/$file"
case "$from" in
  http://*|https://*) curl --fail --location --silent --show-error -o "$archive" "$from" ;;
  *) [[ -f "$from" ]] || { echo "fetch.sh: archive not found: $from" >&2; exit 1; }; archive="$from" ;;
esac

actual="$(shasum -a 256 "$archive" | awk '{print $1}')"
if [[ "$actual" != "$sha" ]]; then
  echo "fetch.sh: SHA-256 mismatch for $file: expected $sha, got $actual" >&2; exit 3
fi
count="$(tar -tzf "$archive" | wc -l | tr -d ' ')"
if [[ "$count" != "$files" ]]; then
  echo "fetch.sh: $file has $count entries, the pointer says $files" >&2; exit 1
fi

new="$parent/.$(basename "$target").new-$$"
rm -rf "$new"; mkdir "$new"
trap 'rm -rf "$work" "$new"' EXIT
tar -xzf "$archive" -C "$new" --no-same-owner
[[ -f "$new/catalog.json" ]] || { echo "fetch.sh: the archive has no catalog.json" >&2; exit 1; }

old=""
if [[ -e "$target" ]]; then
  old="$parent/$(basename "$target").old-$$"
  mv "$target" "$old"
fi
if mv "$new" "$target"; then
  [[ -z "$old" ]] || rm -rf "$old"
else
  [[ -z "$old" ]] || mv "$old" "$target"
  echo "fetch.sh: swap failed, the old data is back" >&2; exit 1
fi
echo "fetch.sh: $target now holds $file ($files files)"
