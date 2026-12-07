# Products/PointCounts: overlay points per UAT

## What it is

The `point-count` spec kind (ADR-0045). A spec names a published overlay, a zero rule, a date property or a snapshot
period, plausible years and filters. `PointCountBuilder` counts the overlay's points per UAT and year;
`PointCountOverlayReader` reads the overlay (Core's derived step asks through `IOverlayCountBuilder.ReadFeatures`, a
Core contract with `IDerivedDatasetBuilder`); `PointCountInputs` holds the inputs; `PointCountKind` reads and checks the
file. The overlay's properties are checked against its builder when the pipeline is put together.

## Sources

None of its own. The overlay's source and licence carry over.

## Builds

Specs of kind `point-count` (3): `ro-earthquakes-uat` (USGS), `ro-fire-detections-uat` (NASA FIRMS),
`ro-wikidata-monuments-count` (Wikidata).

## Known source defects

- A zero rule is a label for `coverage-gap` only: a count of 0 means "none recorded" and says so (see Wikidata).
- Points outside every UAT are counted by the overlay, not here (`geo.outside`).

## Adding to it

A new count: a spec file of kind `point-count` for an overlay that already exists. No code.
