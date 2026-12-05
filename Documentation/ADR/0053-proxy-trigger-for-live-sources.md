# ADR-0053: A proxy for live sources as an M2 trigger (proposal)

**Status:** Proposed (2026-12-05, wave 16 (`Documentation/Roadmap/history.md`)); the owner decides (roadmap O10, O15).
Research 07 ADR 6 (`gods-eye-design.md` §6).

## Context
- M2 (ASP.NET Core API + PostgreSQL/PostGIS) starts when a trigger in `Research/04-backend-assessment.md` is met.
  Trigger 3 ("a source over ~50 MB") is out of date: the pipeline now streams multi-GB files and publishes aggregates
  (ADR-0049).
- Live sources other than USGS need a key, a CORS-less fetch or storage terms that a browser cannot meet (ADR-0050).

## Decision (proposed)
- Reword M2 trigger 3 to "a source that cannot be reduced to aggregates at build time" (O10).
- Add a trigger: "a live source the owner wants that needs a key, a proxy or server-side caching". Until the owner
  names one, there is no proxy and no key anywhere in the site.
- When a proxy comes, it is part of M2 (same host, same licence records), forwards only the listed live sources,
  caches no longer than each source's terms allow, and keeps keys server-side.

## Consequences
- Wave 16 ships the USGS layer only; ANM warnings, aircraft, transit and webcams stay design work.
