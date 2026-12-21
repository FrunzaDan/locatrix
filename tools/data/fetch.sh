#!/usr/bin/env bash
# Fetch the data bundle named by a pointer and swap it in as src/UI/public/data (ADR-0039).
# Usage: tools/data/fetch.sh <pointer.json> [--from <archive path or URL>] [--replace] [--target <dir>]
# An interrupted download is kept in $TMPDIR and continued by the next try or the next run.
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
files="$(jq -r '.files' "$pointer")"; bytes="$(jq -r '.bytes // 0' "$pointer")"; url="$(jq -r '.url // empty' "$pointer")"
[[ -n "$from" ]] || from="$url"
[[ -n "$from" ]] || { echo "fetch.sh: no --from and the pointer's url is null" >&2; exit 2; }

# The archive's name says how it is packed: .tar.zst, or .tar.gz for a bundle from before 2026-12-21.
case "$file" in
  *.tar.zst)
    command -v zstd >/dev/null 2>&1 || { echo "fetch.sh: $file needs zstd (brew install zstd)" >&2; exit 1; }
    unpack() { zstd -dc --long=27 --quiet "$1"; } ;;
  *.tar.gz) unpack() { gzip -dc "$1"; } ;;
  *) echo "fetch.sh: unknown archive type: $file" >&2; exit 2 ;;
esac

# download <url> <file>: continues what is already in <file>; five tries, each from where the last one stopped.
download() {
  local try have status
  for try in 1 2 3 4 5; do
    have=0; [[ ! -f "$2" ]] || have="$(wc -c < "$2" | tr -d ' ')"
    if [[ $bytes -gt 0 && $have -eq $bytes ]]; then return 0; fi
    if [[ $bytes -gt 0 && $have -gt $bytes ]]; then rm -f "$2"; fi
    if curl --fail --location --silent --show-error --continue-at - -o "$2" "$1"; then return 0; else status=$?; fi
    [[ $status -ne 33 ]] || rm -f "$2" # the server cannot continue a download: start over
    [[ $try -eq 5 ]] || { echo "fetch.sh: download interrupted, trying again ($try of 4)" >&2; sleep $((try * 2)); }
  done
  echo "fetch.sh: download failed; what arrived is kept in $2 and continued next time" >&2
  return 1
}

target="$(mkdir -p "$(dirname "$target")" && cd "$(dirname "$target")" && pwd)/$(basename "$target")"
if [[ -d "$target" && -n "$(ls -A "$target" 2>/dev/null)" && $replace -eq 0 ]]; then
  echo "fetch.sh: $target is not empty; use --replace to swap it" >&2; exit 4
fi

parent="$(dirname "$target")"
downloaded=""
case "$from" in
  http://*|https://*)
    archive="${TMPDIR:-/tmp}"; archive="${archive%/}/locatrix-bundle-$sha.part"; downloaded="$archive"
    download "$from" "$archive" ;;
  *) [[ -f "$from" ]] || { echo "fetch.sh: archive not found: $from" >&2; exit 1; }; archive="$from" ;;
esac

actual="$(shasum -a 256 "$archive" | awk '{print $1}')"
if [[ "$actual" != "$sha" ]]; then
  [[ -z "$downloaded" ]] || rm -f "$downloaded" # wrong bytes: continuing them would never match
  echo "fetch.sh: SHA-256 mismatch for $file: expected $sha, got $actual" >&2; exit 3
fi
new="$parent/.$(basename "$target").new-$$"
rm -rf "$new"; mkdir "$new"
trap 'rm -rf "$new"' EXIT
unpack "$archive" | tar -xf - -C "$new" --no-same-owner
count="$(find "$new" -type f | wc -l | tr -d ' ')"
if [[ "$count" != "$files" ]]; then
  echo "fetch.sh: $file holds $count files, the pointer says $files" >&2; exit 1
fi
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
[[ -z "$downloaded" ]] || rm -f "$downloaded"
echo "fetch.sh: $target now holds $file ($files files)"
