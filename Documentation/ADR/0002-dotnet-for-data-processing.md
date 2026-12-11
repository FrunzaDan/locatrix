# ADR-0002: .NET 10 for data processing

**Status:** Accepted (2026-12-02)

## Context
Processing needs HTTP, CSV/JSON, JSON-stat, text normalisation, geometry simplification and reprojection. The
backend constraint is .NET 10; Python only with strong justification.

## Decision
The pipeline is C# / .NET 10 (`src/API/LocatrixApi/`): System.Text.Json, a small CSV reader, NetTopologySuite
(+ GeoJSON4STJ) for geometry. No Python.

## Consequences
+ One backend language; the future API reuses the same assemblies.
− Raster processing is weaker in .NET; decided per source when needed (ADR-0017, ADR-0068, ADR-0069).
