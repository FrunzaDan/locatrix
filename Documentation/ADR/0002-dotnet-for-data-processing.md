# ADR-0002: .NET 10 for data processing

**Status:** Accepted (2026-12-02)

## Context
Processing needs: HTTP, CSV/JSON parsing, JSON-stat decoding, text normalization, geometry
simplification and reprojection. The backend constraint is .NET 10; Python is allowed only with strong justification.

## Decision
Implement the pipeline in C# / .NET 10 (`src/API/LocatrixApi/`), using System.Text.Json, a small dependency-free CSV
reader, and NetTopologySuite (+ GeoJSON4STJ) for geometry. No Python.

## Consequences
+ One backend language. The future API reuses the same Domain and Ingestion assemblies.
− Raster processing (Copernicus) is weaker in .NET. Revisit (GDAL bindings vs PostGIS raster vs a Python
  worker) when CLMS data is scheduled. That decision is deferred, not made.
