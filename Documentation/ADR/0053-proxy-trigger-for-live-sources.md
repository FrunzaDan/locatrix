# ADR-0053: A proxy for live sources as an M2 trigger (proposal)

**Status:** Proposed (2026-12-05, wave 16); the owner decides (roadmap O10, O15). Research 07 ADR 6.

## Context
- M2 (ASP.NET Core API + PostgreSQL/PostGIS) starts when a trigger in ADR-0001 is met.
  Trigger 3 ("a source over ~50 MB") is out of date: the pipeline streams multi-GB files (ADR-0049).
- Live sources other than USGS (and later EMSC) need a key, a CORS-less fetch or storage terms a browser cannot meet
  (ADR-0050).

## Decision (proposed)
- Reword trigger 3 to "a source that cannot be reduced to aggregates at build time" (O10).
- Add a trigger: "a live source the owner wants that needs a key, a proxy or server-side caching". Until then, no
  proxy and no key anywhere in the site.
- A proxy, when it comes, is part of M2, forwards only listed live sources, caches no longer than their terms allow,
  and keeps keys server-side.

## Consequences
- ANM warnings, aircraft, transit positions and webcams stay design work.
