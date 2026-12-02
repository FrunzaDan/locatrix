# ADR-0001: Staged architecture — static data pipeline first, API + PostGIS later

**Status:** Accepted (2026-12-02)

## Context
The platform needs ingestion, normalization, geographic matching, and provenance from day one. Verified
constraints: INS TEMPO is HTTP-only with no CORS; ANOFM CSVs need cleaning and name matching; ONRC files
are ~700 MB. Milestone 1 needs only ~50k observations and 42 polygons. Preference: no backend unless needed.

## Options
- **A. Frontend-only, live APIs.** TEMPO unreachable, no provenance, messy data cleaned in the browser. Rejected.
- **B. Angular + ASP.NET Core + PostGIS now.** Complete, but heavy for M1 (DB ops, migrations, hosting) with
  no capability the users would see that static files can't serve. Rejected for M1.
- **C. Staged.** .NET 10 CLI pipeline produces versioned static artifacts. ASP.NET Core API + PostGIS
  are introduced at explicit triggers.

## Decision
Option C. Server-side *processing* is necessary now (justified by TEMPO, data quality, provenance).
A server-side *runtime API* is not necessary yet. Triggers for the API are listed in
`Documentation/Research/04-backend-assessment.md` (auth, uploads, ONRC, UAT spatial queries, artifact size, admin-triggered imports).

## Consequences
+ Static hosting, near-zero ops, fast, reproducible builds; real data from day one.
+ Domain + Ingestion code is reused by the future API.
− Data refresh needs a CI job (no live imports from the UI).
− All filtering happens client-side, which is fine only while artifacts stay small (budget: <5 MB per view).
− No per-user features until Milestone 2.
