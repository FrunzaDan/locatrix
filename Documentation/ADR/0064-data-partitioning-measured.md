# ADR-0064: Data partitioning: measured, not adopted now (place files whole, one bundle)

**Status:** Accepted (main session under the owner's go for phases 5–8, 2026-12-06: "measure first, decide with
numbers"; the owner may overturn). Follows ADR-0037, ADR-0039 and ADR-0063.

## Context
Measured 2026-12-06 on the contract-v4 data (4,983 files, 1.8 GB):
- **Place files:** 3,233 files, 788 MB (3,181 municipalities × ~246 KB; 42 counties × ~486 KB). A municipality file
  holds 119 datasets with versions (172 of its 246 KB), so any municipality-level dataset change rewrites all 3,181.
  The `places` step takes 20–32 s.
- **Browser:** a place page reads one file, 246 KB raw / 45 KB gzip. Per-dataset shards would cost up to 119
  requests, each carrying other places' rows.
- **Bundle:** gzip -6 gives places 150 MB, datasets 120 MB, overlays 42 MB, core 11 MB (323 MB). A typical release
  touches 281 of 323 MB (87 %) in a four-part split; parts would save only the overlays (13 %).

## Decision
- Keep place files whole and one bundle. Shards would cost every visitor; a split bundle would add release steps for
  13 % less upload.
- Revisit, measuring the same numbers, when: the bundle passes 1 GB compressed or releases become more than weekly;
  the `places` step passes 5 minutes or a place file passes 1 MB raw / 150 KB gzip; or a second country is added (then
  split the bundle by country first: `geo/<CC>`, `places/<CC>`, `content/<CC>`).

## Consequences
- No change to the pipeline, place files, `pack.sh` or `fetch.sh`.
