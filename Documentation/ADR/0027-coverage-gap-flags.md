# ADR-0027: Coverage gaps: "none mapped" is flagged, kept, and left out of colour classes and ranks

**Status:** Accepted (2026-12-03)

## Decision
- A catalog flag may have `coverageGap: true`: the value only records that the source has nothing for the place
  where coverage is known to be incomplete. The value is kept (never replaced by null).
- Locatrix's own code `unmapped` ("none mapped in OpenStreetMap") flags every OSM count 0 (`osm.none-mapped`).
- Ratios carry a flag only when they name it (`CarriedFlags`); other input flags are reported
  (`derived.flags-not-carried`).
- The web app reacts to `coverageGap` only (no source logic): colour classes from measured values; gap places
  hatched; left out of ranks, verdicts and correlations (counted); CSVs keep value and flag with an empty rank.
