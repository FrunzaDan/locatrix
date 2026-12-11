# ADR-0001: Staged architecture — static data pipeline first, API + PostGIS later

**Status:** Accepted (2026-12-02)

## Context
The platform needs ingestion, normalisation, geographic matching and provenance from day one. INS TEMPO is
HTTP-only with no CORS, ANOFM CSVs need cleaning and name matching, ONRC files are ~700 MB. Milestone 1 needs
~50k observations and 42 polygons. Preference: no backend unless needed. Rejected: frontend-only on live APIs
(TEMPO unreachable, no provenance); ASP.NET Core + PostGIS now (heavy, nothing users would see).

## Decision
A .NET 10 CLI pipeline produces versioned static artifacts. An ASP.NET Core API + PostGIS come at explicit
triggers (auth, uploads, ONRC, UAT spatial queries,
artifact size, admin-triggered imports).

## Consequences
+ Static hosting, near-zero ops, reproducible builds; real data from day one. Domain code is reused by the API.
− Data refresh needs a scheduled job; all filtering is client-side (budget: < 5 MB per view); no per-user features
  until Milestone 2.
