# ADR-0034: Dependents, unchanged boundaries, `build --changed` and the streaming raw store

**Status:** Accepted (2026-12-04). Boundary keep rule generalised by ADR-0038.

## Context
- `--only x` silently rebuilt derived datasets reading x directly (not ratios of ratios, in registration order).
- Geography and boundaries were rebuilt every run (~18 s).
- A scheduled refresh needs to know which sources changed without downloading them. Sources state it: CKAN
  `metadata_modified`, Eurostat JSON-stat `updated`, TEMPO `ultimaActualizare`, HTTP `Last-Modified`. ArcGIS, USGS,
  ANM and census pages carry no usable date.
- Downloads needed an idle timeout and a stream API.

## Decision
- **Dependents** from `IDerivedDatasetBuilder.InputDatasetIds`: `--only` adds every derived dataset that reads a
  selected id, transitively, inputs first (a cycle stops the build). `--no-dependents` leaves them (`notRebuilt`).
- **Boundaries** record `inputs` (code, geography, source files' SHA-256) and are kept when unchanged
  (`build.unchanged`).
- **`build --changed`**: each step records the `sources` it really read (`RawRequestLog`); `--changed` re-asks each
  source's date once and runs a step when never built, failed, stale or a source changed; a source without a date is
  "unknown" (run; skip with `--changed=strict`). Freshness goes to the build report only. `--dry-run` writes nothing.
- **Raw store**: downloads stream to a `.part` file hashed while written; idle timeout 5 min
  (`SourceUnavailableException`); `RawFile.OpenRead()`; one fetch per request per refresh run.

## Consequences
+ `--only` says what it rebuilds; a three-dataset run went from 24 s to 6 s, byte-identical.
+ A weekly `--changed` asks ~45 metadata requests (~3 s).
− CKAN dates the package, not a file at an external URL; a metadata edit counts as a change.

## Amendments
- **2026-12-04, wave 10, the changelog.** `changelog.json` (`{schemaVersion, entries}`, newest first): `added`,
  `changed`, `removed` per dataset and overlay, from comparing the new catalog with the one on disk. Seeded from version
  dates and marked `seeded: true` ("Current version", not "Added"). The web shows "Last changed", "Last checked" and a
  "Recently changed" card.
