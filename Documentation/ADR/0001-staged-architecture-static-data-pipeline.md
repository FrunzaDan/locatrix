# ADR-0001: Staged architecture — static data pipeline first, API + PostGIS later

**Status:** Accepted (2026-12-02)

## Decision
A .NET 10 CLI pipeline produces versioned static artifacts. An ASP.NET Core API + PostGIS come only at explicit
triggers (auth, uploads, a source that cannot be reduced to aggregates at build time (O10, owner 2026-12-17), UAT
spatial queries, artifact size, admin-triggered imports). Until then all filtering is client-side (budget: < 5 MB per view).
