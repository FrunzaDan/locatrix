#!/usr/bin/env bash
# Pack src/UI/public/data into locatrix-data-<version>.tar.zst plus a pointer data-bundle.json (ADR-0039).
# Usage: tools/data/pack.sh [--out <dir>] [--source <data dir>]
# The archive is reproducible: entries sorted by name, uid/gid 0 and no owner names, every mtime fixed to the
# report's generatedAt, no macOS resource forks; the same zstd release gives the same bytes. The 128 MB window
# (--long=27) finds the values a place file repeats from its dataset files: about a third smaller than gzip -9.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source_dir="$root/src/UI/public/data"
out="${TMPDIR:-/tmp}"

usage() { echo "Usage: pack.sh [--out <dir>] [--source <data dir>]" >&2; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) [[ $# -ge 2 ]] || { usage; exit 2; }; out="$2"; shift 2 ;;
    --source) [[ $# -ge 2 ]] || { usage; exit 2; }; source_dir="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) usage; exit 2 ;;
  esac
done

command -v zstd >/dev/null 2>&1 || { echo "pack.sh: needs zstd (brew install zstd)" >&2; exit 1; }
[[ -f "$source_dir/build-report.json" && -f "$source_dir/catalog.json" ]] || {
  echo "pack.sh: $source_dir has no build-report.json / catalog.json" >&2; exit 1; }
mkdir -p "$out"
out="$(cd "$out" && pwd)"
source_dir="$(cd "$source_dir" && pwd)"
case "$out/" in "$root"/*) echo "pack.sh: --out must be outside the repository ($root)" >&2; exit 2 ;; esac

# A release is a real build (ADR-0071): a step kept by `build --keep` was not checked against its code, spec or sources.
# A step with many issues lists them in build-report/<id>.json and only counts them in the report (`issueCounts`).
kept_by_request="$(jq -r '[.steps[]? | select(any(.issues[]?, .issueCounts[]?; .code == "build.kept-by-request")) | .id] | join(", ")' "$source_dir/build-report.json")"
[[ -z "$kept_by_request" ]] || {
  echo "pack.sh: the build report holds steps kept by request (build --keep): $kept_by_request. Run a build without --keep first." >&2; exit 1; }

# Before a release the whole browser suite should have passed on this data (ADR-0072): a reminder, not a refusal.
full_pass="$root/src/UI/test-results/e2e-full-pass.json"
catalog_at="$(jq -r '.generatedAt' "$source_dir/catalog.json")"
if [[ ! -f "$full_pass" || "$(jq -r '.catalogGeneratedAt' "$full_pass")" != "$catalog_at" ]]; then
  echo "pack.sh: reminder: no full e2e pass on this build (run ./build-test.sh --full before releasing)." >&2
fi

generated_at="$(jq -r '.generatedAt' "$source_dir/build-report.json")"
[[ -n "$generated_at" && "$generated_at" != "null" ]] || { echo "pack.sh: no generatedAt in build-report.json" >&2; exit 1; }
# 2026-12-04T12:50:20.998023+00:00 -> 2026-12-04T12-50-20Z (file-name safe, UTC)
epoch_src="${generated_at%%.*}"; epoch_src="${epoch_src%%+*}"; epoch_src="${epoch_src%Z}"
version="$(echo "$epoch_src" | tr ':' '-')Z"
mtime="$(echo "$epoch_src" | sed 's/T/ /')"

archive_name="locatrix-data-$version.tar.zst"
archive="$out/$archive_name"
work="$(mktemp -d "$out/.pack.XXXXXX")"
trap 'rm -rf "$work"' EXIT

(cd "$source_dir" && LC_ALL=C find . -type f | sed 's|^\./||' | LC_ALL=C sort) > "$work/list.txt"
files="$(wc -l < "$work/list.txt" | tr -d ' ')"
unpacked_bytes="$(cd "$source_dir" && tr '\n' '\0' < "$work/list.txt" | xargs -0 stat -f %z | awk '{s+=$1} END {printf "%d", s}')"

# macOS bsdtar has no --mtime: an mtree spec gives every entry the same uid/gid 0, mode 644 and the report's time.
# File names must be plain (mtree would need escaping otherwise); the data has none.
if grep -q '[^A-Za-z0-9._/-]' "$work/list.txt"; then
  echo "pack.sh: a file name has characters outside A-Za-z0-9._/-" >&2; exit 1
fi
epoch="$(TZ=UTC date -j -f '%Y-%m-%d %H:%M:%S' "$mtime" +%s)"
{ echo '#mtree'; echo "/set type=file uid=0 gid=0 mode=644 time=$epoch.0"; sed 's|^|./|' "$work/list.txt"; } > "$work/spec.mtree"
(cd "$source_dir" && COPYFILE_DISABLE=1 tar --format ustar --uname '' --gname '' -cf - "@$work/spec.mtree") \
  | zstd -10 --long=27 -T4 --quiet -o "$work/$archive_name"

mv "$work/$archive_name" "$archive"
sha="$(shasum -a 256 "$archive" | awk '{print $1}')"
bytes="$(stat -f %z "$archive")"

jq -n --arg version "$version" --arg generatedAt "$generated_at" --arg file "$archive_name" --arg sha "$sha" \
  --argjson bytes "$bytes" --argjson files "$files" --argjson unpacked "$unpacked_bytes" \
  '{version: $version, generatedAt: $generatedAt, file: $file, sha256: $sha, bytes: $bytes, files: $files, unpackedBytes: $unpacked, url: null}' \
  > "$out/data-bundle.json"

echo "pack.sh: $archive ($bytes bytes, $files files, $unpacked_bytes bytes unpacked)"
echo "pack.sh: pointer $out/data-bundle.json (sha256 $sha)"
