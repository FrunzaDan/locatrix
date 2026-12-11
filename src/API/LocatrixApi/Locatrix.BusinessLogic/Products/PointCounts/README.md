# Products/PointCounts: overlay points per UAT

The `point-count` spec kind (ADR-0045): a spec names a published overlay, a zero rule, a date property or snapshot
period, plausible years and filters; `PointCountBuilder` counts points per UAT and year. The overlay's source and
licence carry over.

Builds (3): `ro-earthquakes-uat` (USGS), `ro-fire-detections-uat` (NASA FIRMS), `ro-wikidata-monuments-count`.

- A zero rule labels `coverage-gap` zeros only: 0 means "none recorded" and says so.
- Points outside every UAT are counted by the overlay (`geo.outside`).

Adding: a spec of kind `point-count` for an existing overlay. No code.
