#!/usr/bin/env bash
# Checks a running Locatrix host against the host rules (Documentation/Hosting.md; ADR-0026 layout, ADR-0019 basemap).
# curl only. One line per check: PASS / FAIL / SKIP and what it saw. Exit 1 if any check FAILs.
#   tools/host/check-host.sh <base-url> [--basemap <folder-url>] [--place <id>]
# <base-url>   where the app root is served, e.g. http://localhost:4436/ or https://example.org/
# --basemap    a (possibly cross-origin) folder URL holding basemap.pmtiles; adds the CORS checks. Without it the
#              basemap is looked for at <base-url>basemap/basemap.pmtiles (SKIP if absent) and CORS is not checked.
# --place      an id to use in the /ro/places/<id> deep link (any id works: the host serves the same page for it).
set -euo pipefail

base="" basemap="" place="example-place"
while [ $# -gt 0 ]; do
  case "$1" in
    --basemap) basemap="${2:?--basemap needs a URL}"; shift 2 ;;
    --place) place="${2:?--place needs an id}"; shift 2 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) base="$1"; shift ;;
  esac
done
[ -n "$base" ] || { echo "usage: check-host.sh <base-url> [--basemap <folder-url>] [--place <id>]" >&2; exit 2; }
base="${base%/}/"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fails=0
report() { # status name detail
  printf '%-4s %-34s %s\n' "$1" "$2" "$3"
  if [ "$1" = FAIL ]; then fails=$((fails + 1)); fi
}

# fetch <name> <url> [curl args...]: headers to $work/<name>.h, body to $work/<name>.b; no redirects followed.
fetch() {
  local name="$1" url="$2"; shift 2
  curl -s --max-time 60 -o "$work/$name.b" -D "$work/$name.h" "$@" "$url" || : > "$work/$name.h"
}
status() { awk 'NR==1{print $2}' "$work/$1.h" | tr -d '\r'; }
hdr() { # name header → last value, lower-cased header names matched, empty if absent
  { grep -i "^$2:" "$work/$1.h" || true; } | tail -1 | sed 's/^[^:]*: *//' | tr -d '\r'
}
has_base() { grep -q "<base href=\"$2\"" "$work/$1.b"; }

# --- Pages: root, languages, SPA fallback, missing data file -----------------------------------------------------
fetch root "$base"
if [ "$(status root)" = 200 ] && grep -q '<base href="/"' "$work/root.b"; then
  report PASS "/ root page" "200, root index.html (base /)"
else
  report FAIL "/ root page" "status $(status root), expected 200 with <base href=\"/\">"
fi
for lang in en ro; do
  fetch "$lang" "${base}$lang/"
  if [ "$(status "$lang")" = 200 ] && has_base "$lang" "/$lang/"; then
    report PASS "/$lang/ index" "200, $lang/index.html (base /$lang/)"
  else
    report FAIL "/$lang/ index" "status $(status "$lang"), expected 200 with <base href=\"/$lang/\">"
  fi
done
fetch deep_en "${base}en/explore?level=county&x=1"
if [ "$(status deep_en)" = 200 ] && has_base deep_en "/en/"; then
  report PASS "/en/explore?... fallback" "200, the English index.html"
else
  report FAIL "/en/explore?... fallback" "status $(status deep_en), expected 200 with <base href=\"/en/\">"
fi
fetch deep_ro "${base}ro/places/$place"
if [ "$(status deep_ro)" = 200 ] && has_base deep_ro "/ro/"; then
  report PASS "/ro/places/<id> fallback" "200, the Romanian index.html"
else
  report FAIL "/ro/places/<id> fallback" "status $(status deep_ro), expected 200 with <base href=\"/ro/\">"
fi
fetch missing "${base}data/does-not-exist-$$.json"
if [ "$(status missing)" = 404 ]; then
  report PASS "missing data file is 404" "404 (not the index page)"
else
  report FAIL "missing data file is 404" "status $(status missing); a missing file must be 404, not the SPA fallback"
fi

# --- Range on .pmtiles ---------------------------------------------------------------------------------------------
fetch catalog "${base}data/catalog.json" -H 'Accept-Encoding: br, gzip'
pm="$(grep -o '"[^"]*\.pmtiles"' "$work/catalog.b" 2>/dev/null | head -1 | tr -d '"' || true)"
if [ -z "$pm" ] && [ "$(hdr catalog content-encoding)" != "" ]; then
  # The body was compressed: ask again for the plain bytes to find a tile archive.
  fetch catalog_plain "${base}data/catalog.json" -H 'Accept-Encoding: identity'
  pm="$(grep -o '"[^"]*\.pmtiles"' "$work/catalog_plain.b" 2>/dev/null | head -1 | tr -d '"' || true)"
fi

range_check() { # label url
  local label="$1" url="$2" len cr ce st
  fetch "r_$$" "$url" -H 'Range: bytes=0-99' -H 'Accept-Encoding: br, gzip'
  st="$(status "r_$$")"
  cr="$(hdr "r_$$" content-range)"
  ce="$(hdr "r_$$" content-encoding)"
  len="$(wc -c < "$work/r_$$.b" | tr -d ' ')"
  if [ "$st" = 206 ] && [ -n "$cr" ] && [ "$len" = 100 ]; then
    report PASS "$label Range" "206, Content-Range: $cr, $len bytes"
  else
    report FAIL "$label Range" "status $st, Content-Range '${cr:-none}', $len bytes (want 206, a Content-Range, 100 bytes)"
  fi
  if [ -z "$ce" ] || [ "$ce" = identity ]; then
    report PASS "$label not compressed" "no Content-Encoding (Range stays on the file's own bytes)"
  else
    report FAIL "$label not compressed" "Content-Encoding: $ce; the host must not compress .pmtiles"
  fi
}
if [ -n "$pm" ]; then
  range_check "data $pm" "${base}data/$pm"
else
  report SKIP "data .pmtiles Range" "no .pmtiles path found in data/catalog.json"
fi

bm_url="${basemap:+${basemap%/}/basemap.pmtiles}"
[ -n "$bm_url" ] || bm_url="${base}basemap/basemap.pmtiles"
fetch bm_probe "$bm_url" -H 'Range: bytes=0-0'
if [ "$(status bm_probe)" = 206 ] || [ "$(status bm_probe)" = 200 ]; then
  range_check "basemap" "$bm_url"
else
  report SKIP "basemap Range" "no basemap at $bm_url (status $(status bm_probe)); the app falls back to OpenFreeMap"
fi

# --- Compression -----------------------------------------------------------------------------------------------------
enc="$(hdr catalog content-encoding)"
case "$enc" in
  br|gzip) report PASS "catalog.json compressed" "Content-Encoding: $enc" ;;
  *) report FAIL "catalog.json compressed" "Content-Encoding '${enc:-none}' with Accept-Encoding: br, gzip" ;;
esac
js="$(grep -o 'main-[A-Za-z0-9_-]*\.js' "$work/en.b" | head -1 || true)"
css="$(grep -o 'styles-[A-Za-z0-9_-]*\.css' "$work/en.b" | head -1 || true)"
if [ -z "$js" ]; then
  report FAIL "hashed JS found" "no main-<hash>.js in /en/ index.html"
else
  fetch js "${base}en/$js" -H 'Accept-Encoding: br, gzip'
  enc="$(hdr js content-encoding)"
  case "$enc" in
    br|gzip) report PASS "$js compressed" "Content-Encoding: $enc" ;;
    *) report FAIL "$js compressed" "Content-Encoding '${enc:-none}' with Accept-Encoding: br, gzip" ;;
  esac
fi

# --- Caching -----------------------------------------------------------------------------------------------------------
long_immutable() { # name → 0 if max-age >= 1 year and immutable
  local cc max
  cc="$(hdr "$1" cache-control)"
  max="$(printf '%s' "$cc" | sed -n 's/.*max-age=\([0-9][0-9]*\).*/\1/p')"
  [ -n "$max" ] && [ "$max" -ge 31536000 ] && printf '%s' "$cc" | grep -qi immutable
}
if [ -n "$js" ]; then
  if long_immutable js; then report PASS "$js cache" "Cache-Control: $(hdr js cache-control)"
  else report FAIL "$js cache" "Cache-Control '$(hdr js cache-control)'; want max-age >= 31536000 and immutable"; fi
fi
if [ -n "$css" ]; then
  fetch css "${base}en/$css"
  if long_immutable css; then report PASS "$css cache" "Cache-Control: $(hdr css cache-control)"
  else report FAIL "$css cache" "Cache-Control '$(hdr css cache-control)'; want max-age >= 31536000 and immutable"; fi
fi
revalidates() { # name → 0 if the response must be revalidated every time
  local cc
  cc="$(hdr "$1" cache-control)"
  printf '%s' "$cc" | grep -qiE 'no-cache|no-store|max-age=0'
}
for page in root en ro; do
  label="index.html ($([ $page = root ] && echo / || echo "/$page/"))"
  if revalidates $page; then report PASS "$label cache" "Cache-Control: $(hdr $page cache-control)"
  else report FAIL "$label cache" "Cache-Control '$(hdr $page cache-control)'; want no-cache"; fi
done
# Most data files keep their address between builds (catalog.json, datasets/<id>/observations.json: the version lives
# inside the file, ADR-0009), so they must be revalidated, never cached as immutable. Recommended: no-cache plus an ETag.
if revalidates catalog && ! hdr catalog cache-control | grep -qi immutable; then
  report PASS "data files cache" "catalog.json Cache-Control: $(hdr catalog cache-control) (revalidate; names are not versioned)"
else
  report FAIL "data files cache" "catalog.json Cache-Control '$(hdr catalog cache-control)'; recommend no-cache (names are not versioned)"
fi
# The yearly observations, twins and Gaps parts are asked for with their content hash (?v=<hash>), so they may be kept for
# a year; the index that names the hashes may not. Checked on the first Gaps part of the catalog's first country.
fetch catalog_id "${base}data/catalog.json" -H 'Accept-Encoding: identity'
country="$(grep -o '"countries":\[{"code":"[^"]*"' "$work/catalog_id.b" | head -1 | sed 's/.*"code":"//; s/"//' || true)"
[ -z "$country" ] || fetch gaps_index "${base}data/gaps/$country/index.json" -H 'Accept-Encoding: identity'
versioned="$([ -z "$country" ] || grep -o '"path":"[^"]*","hash":"[^"]*"' "$work/gaps_index.b" | head -1 | sed 's/"path":"//; s/","hash":"/?v=/; s/"$//' || true)"
if [ -z "$versioned" ]; then
  report SKIP "hashed data files cache" "no Gaps index with hashes found"
else
  fetch versioned "${base}data/$versioned"
  if [ "$(status versioned)" = 200 ] && long_immutable versioned; then
    report PASS "hashed data files cache" "$versioned Cache-Control: $(hdr versioned cache-control)"
  else
    report FAIL "hashed data files cache" "$versioned status $(status versioned), Cache-Control '$(hdr versioned cache-control)'; want max-age >= 31536000 and immutable"
  fi
  if revalidates gaps_index; then report PASS "hash index cache" "gaps/$country/index.json Cache-Control: $(hdr gaps_index cache-control)"
  else report FAIL "hash index cache" "gaps/$country/index.json Cache-Control '$(hdr gaps_index cache-control)'; want no-cache"; fi
fi

# --- Framing -------------------------------------------------------------------------------------------------------------
for lang in en ro; do
  fetch "embed_$lang" "${base}$lang/embed/map?place=x"
  csp="$(hdr "embed_$lang" content-security-policy)"
  xfo="$(hdr "embed_$lang" x-frame-options)"
  if [ "$(status "embed_$lang")" = 200 ] && printf '%s' "$csp" | grep -q 'frame-ancestors \*' && [ -z "$xfo" ]; then
    report PASS "/$lang/embed/map framing" "CSP: $csp, no X-Frame-Options"
  else
    report FAIL "/$lang/embed/map framing" "status $(status "embed_$lang"), CSP '${csp:-none}', X-Frame-Options '${xfo:-none}' (want frame-ancestors *, no X-Frame-Options)"
  fi
done
for target in root en ro deep_en deep_ro; do
  csp="$(hdr $target content-security-policy)"
  if printf '%s' "$csp" | grep -q "frame-ancestors 'self'" && ! printf '%s' "$csp" | grep -q 'frame-ancestors [^;]*\*'; then
    report PASS "framing $target" "CSP: $csp"
  else
    report FAIL "framing $target" "CSP '${csp:-none}'; want frame-ancestors 'self'"
  fi
done

# --- CORS (only for a cross-origin basemap) ------------------------------------------------------------------------------
if [ -n "$basemap" ]; then
  fetch cors "$bm_url" -H 'Origin: https://example.org' -H 'Range: bytes=0-99'
  acao="$(hdr cors access-control-allow-origin)"
  if [ -n "$acao" ]; then report PASS "basemap CORS origin" "Access-Control-Allow-Origin: $acao"
  else report FAIL "basemap CORS origin" "no Access-Control-Allow-Origin on a cross-origin request"; fi
  fetch pre "$bm_url" -X OPTIONS -H 'Origin: https://example.org' -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: range'
  allow="$(hdr pre access-control-allow-headers)"
  if printf '%s' "$allow" | grep -qiE 'range|\*'; then report PASS "basemap CORS Range" "Access-Control-Allow-Headers: $allow"
  else report FAIL "basemap CORS Range" "preflight answered status $(status pre), Access-Control-Allow-Headers '${allow:-none}'; Range must be allowed"; fi
  expose="$(hdr cors access-control-expose-headers)"
  if printf '%s' "$expose" | grep -qiE 'content-range|\*'; then report PASS "basemap CORS expose" "Access-Control-Expose-Headers: $expose"
  else report FAIL "basemap CORS expose" "Access-Control-Expose-Headers '${expose:-none}'; Content-Range should be exposed"; fi
else
  report SKIP "basemap CORS" "no --basemap <url> given (same-origin data needs no CORS)"
fi

echo
if [ "$fails" -gt 0 ]; then echo "$fails check(s) FAILED"; exit 1; fi
echo "All checks passed"
