# ADR-0053: A proxy for live sources as an M2 trigger (proposal)

**Status:** Proposed (2026-12-05); the owner decides (roadmap O10, O15).

## Decision (proposed)
- ADR-0001's trigger 3 reads "a source that cannot be reduced to aggregates at build time" (O10, decided by the owner 2026-12-17).
- A further M2 trigger: "a live source the owner wants that needs a key, a proxy or server-side caching". Until then,
  no proxy and no key anywhere in the site.
- A proxy, when it comes, is part of M2, forwards only listed live sources, caches no longer than their terms allow,
  and keeps keys server-side.
