# Conventions and rules

## Product rules (from the brief)
- No fake analytics. Every figure is traced to a source in the catalog and shown with its attribution.
- Facts vs assumptions: verify data-source capabilities and cite URLs in docs/research.
- Fail loudly: report issues (`IssueLog` → build report → Data operations page). A failed dataset keeps its
  previous version (stale).
- No hard-coded country in the app; it comes from `APP_CONFIG.defaultCountry` and the catalog.
  Country-specific logic lives in the pipeline (e.g. `RomanianGeographyLoader`, `RomanianGeoAliases`).
- Backend: .NET 10, ASP.NET Core, EF Core, PostgreSQL + PostGIS only; a modular monolith with no microservices.
- No secrets in git; configuration comes from the environment. `.gitignore` covers .env*, *.pfx, local appsettings.

## Licensing
- Check the licence of each new npm/NuGet package (`npm view <pkg> license`, read LICENSE.md if it says
  "SEE LICENSE"). Runtime UI dependencies must be MIT, Apache-2.0 or BSD.
- Data sources need a recorded licence, a commercial-use status (`allowed` / `not-allowed` / `unconfirmed`)
  and an attribution string.

## Code
- C#: nullable, TreatWarningsAsErrors, `latest-recommended` analyzers; records for models.
- TS: strict; no `any` (use `$any` only in templates for DOM events); pure functions in `domain/`.
- Tests: parsers and analytics get unit tests built from real sample data; UI specs use `FakeDataSource`.
- Don't commit unless asked. Don't overwrite or delete files without reading them first.
