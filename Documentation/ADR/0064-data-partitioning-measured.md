# ADR-0064: Data partitioning: measured, not adopted now (place files whole, one bundle)

**Status:** Accepted (main session under the owner's go for phases 5–8, 2026-12-06: "measure first, decide with
numbers"; the owner may overturn). Follows ADR-0037 (place files), ADR-0039 (data bundle) and ADR-0063 (contract v4).

## Context
The modularity plan's phase 8 asked whether to split the published data: place series served from per-dataset shards
instead of whole place files, and the bundle released in parts with their own checksums. Measured 2026-12-06 on the
contract-v4 data (4,983 files, 1.8 GB):
- **Place files:** 3,233 files, 788 MB (3,181 municipalities × ~246 KB; 42 counties × ~486 KB). A municipality file
  holds 119 datasets with each one's version and series (172 KB of its 246 KB). Any change to a dataset with
  municipality values therefore rewrites all 3,181 municipality files. The `places` step takes 20–32 s.
- **Browser:** a place page reads one place file: 246 KB raw, 45 KB gzip, one request (budget `place-uat`: 48
  requests). Serving the series from per-dataset shards would cost up to one request per dataset shown (119), each
  shard carrying other places' rows too: several times the bytes and far over the request budget.
- **Bundle:** one archive, 307 MB for the pinned v3 data. The v4 data compresses (gzip -6) to places 150 MB,
  datasets 120 MB, overlays 42 MB, core (catalog, geo, content, checks, links, report…) 11 MB: 323 MB. A release where
  one municipality-level dataset changed touches core, datasets and places: 281 of 323 MB (87 %) in a four-part
  split; parts would save only the overlays (13 %) unless datasets were split per dataset (217 parts) and place files
  stopped carrying versions, which is the shard option above.

## Options
1. **Keep place files whole and one bundle; revisit on a measured trigger.**
2. Place series in per-dataset shards: cheaper rebuilds (seconds, locally), worse pages (many requests, more bytes).
3. Bundle in four parts with their own SHAs: 13 % less upload for a typical release, four assets to keep in step.

## Decision
- Option 1. The costs partitioning would cut are small and local (a 32 s step, a 323 MB upload the owner makes by
  hand); the cost it adds lands on every visitor (option 2) or on the release steps (option 3).
- Revisit when one of these holds, measuring again with the same numbers:
  - the bundle passes 1 GB compressed, or data releases become more than weekly;
  - the `places` step passes 5 minutes, or a place file passes 1 MB raw / 150 KB gzip;
  - a second country is added (then split the bundle by country first: `geo/<CC>`, `places/<CC>`, `content/<CC>`
    and the `<cc>-` dataset and overlay ids already partition everything but the catalog).

## Consequences
- No change to the pipeline, the place files, `pack.sh` or `fetch.sh`. The measurements and triggers live here; the
  owner's data release steps stay those of `tools/data/README.md`.
