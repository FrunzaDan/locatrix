# Backend Necessity Assessment

Question: does the platform need a server-side component and, if so, which kind, and when?

## Capability-by-capability analysis

| Capability | Browser-only feasible? | Evidence | Needs |
|---|---|---|---|
| Read Eurostat statistics | Yes | CORS `*`, JSON-stat (verified) | — |
| Read GISCO / data.gov.ro files | Yes | CORS `*` (verified) | — |
| Read INS TEMPO | **No** | HTTP-only, no CORS (verified) | Server-side fetch |
| Normalize messy CSVs (ANOFM) | Technically yes, practically no | Encoding damage, name aliases, irregular package names | Deterministic, tested, repeatable processing |
| Geographic identifier matching | Possible but wrong place | Must be done once, reviewed, versioned | Pipeline |
| Provenance & dataset versioning | No | Needs persistent, immutable snapshots | Storage (files or DB) |
| Scheduled imports | No | Needs a scheduler | Job runner (CI cron or hosted service) |
| ONRC (~700 MB CSV) | No | Size verified | Streaming ingestion + database |
| UAT-level polygons (3,181) + spatial queries | Limited | 150–200 MB raw geometry | PostGIS / vector tiles |
| Authentication, tenants | No | — | API |
| User-uploaded datasets | No (persistence, privacy) | — | API + DB + object storage |
| Cross-dataset queries at scale | Limited | — | API + DB |

## Options

**A. Frontend-only, live external APIs.** Lowest ops cost, but TEMPO is unreachable, there's no
provenance, the app depends on third-party uptime and latency, messy data gets cleaned in the browser on
every load, and there's nothing to grow into for uploads/auth. **Rejected.**

**B. Angular + ASP.NET Core API + PostgreSQL/PostGIS from day one.** Covers everything, but for the first
milestone the database would hold ~50k observations and 42 polygons. That costs hosting, migrations,
Docker, and API contracts before a single user-facing feature is validated. **Rejected for Milestone 1**;
it is the target architecture.

**C. Staged: Angular + .NET 10 data pipeline producing static, versioned data artifacts now; ASP.NET Core
API + PostGIS added at defined triggers.** **Selected** (ADR-0001).

## Selected approach in detail (Milestone 1)

- `src/API/LocatrixApi/` — .NET 10 solution:
  - `Locatrix.Domain` — catalog, geography, and observation model (shared with the future API).
  - `Locatrix.BusinessLogic` — source connectors (Eurostat, TEMPO, CKAN/data.gov.ro, HDX), parsers,
    normalizers, geography matcher, publishers.
  - `Locatrix.Cli` — console host: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build`.
- The pipeline downloads raw files into `data/raw/` (cached, git-ignored, checksummed), normalizes and
  matches them, and writes **published artifacts** into `src/UI/public/data/` (committed, so the app
  runs without running the pipeline).
- The Angular app reads the artifacts through a `DataSource` abstraction. Swapping it for an HTTP API
  client later is an implementation change, not a feature rewrite.
- Hosting: any static host/CDN. Scheduled refresh: a CI cron job running the CLI and committing or
  publishing artifacts.

## Triggers for introducing the ASP.NET Core API + PostgreSQL/PostGIS (Milestone 2)

Introduce the runtime backend as soon as **any** of these is planned:
1. Authentication / organizations / saved workspaces.
2. User-uploaded datasets.
3. ONRC or any source larger than ~50 MB per snapshot.
4. UAT-level boundaries with spatial queries (point-in-polygon, radius, zonal stats).
5. Published artifacts above ~10 MB per view, or query patterns needing server-side filtering.
6. Admin-triggered imports with status tracking (instead of CI-only).

The Domain and Ingestion projects are written so that `Locatrix.Api` (ASP.NET Core, OpenAPI, health
checks) and `Locatrix.Infrastructure` (EF Core + Npgsql + NetTopologySuite) can be added without
changing them.

## Why not Python for processing
.NET covers all Milestone 1 needs: HTTP, CSV, JSON, NetTopologySuite for geometry simplification and
reprojection (with ProjNet). Python (GDAL/geopandas/rasterio) becomes justified only for raster
processing (CLMS zonal statistics) if a .NET route (GDAL bindings, or PostGIS raster) proves inadequate.
That decision is deferred to the milestone that brings in CLMS data.
