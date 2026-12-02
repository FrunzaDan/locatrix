# ADR-0009: Versioned published artifact contract

**Status:** Accepted (2026-12-02)

## Context
The pipeline and the SPA are decoupled through files. Later, an API will replace those files.

## Decision
A documented JSON contract (`schemaVersion: 1`, see architecture.md §6): `catalog.json`, `geo/<CC>/entities.json`,
`geo/<CC>/boundaries-<level>.geojson`, `datasets/<id>/observations.json`, `build-report.json`.
Dataset `version` = `<yyyyMMdd>-<first 8 hex of SHA-256 of normalized observations>`, so an unchanged
source keeps the same version hash. Published artifacts are committed to git in Milestone 1.

## Consequences
+ The frontend can be developed and run without the pipeline. The contract maps 1:1 onto future API DTOs.
− Only the latest version is served in M1. History lives in git and in the raw cache.
  Multi-version serving arrives with the database.
