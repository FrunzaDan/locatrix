# ADR-0027: Coverage gaps: "none mapped" is flagged, kept, and left out of colour classes and ranks

**Status:** Accepted (2026-12-03, owner request to fix the OSM zeros). Extends the flags of ADR-0009 and the colours
and ranks of ADR-0015.

## Context
OpenStreetMap pharmacies are mapped in 752 of 3,181 UATs (extract of 2026-12-01). `ro-osm-pharmacies` published 0 for
the other 2,429 and the app showed them as measured lows. Replacing zeros with null (drops a real value, breaks the
non-null contract) and hard-coding OSM in the app (no dataset logic in the web app) were rejected.

## Decision
- **Contract**: a catalog flag may have `coverageGap: true`: the value only records that the source has nothing for
  the place where coverage is known to be incomplete. Optional, no `schemaVersion` bump.
- **Code**: Locatrix's own `unmapped`, "none mapped in OpenStreetMap"; every OSM count 0 is flagged and reported
  (`osm.none-mapped`). The value stays 0.
- **Ratios** carry a flag only when they name it (`CarriedFlags`); other input flags are reported
  (`derived.flags-not-carried`).
- **Web app** (reacting to `coverageGap` only): colour classes from measured values; gap places hatched with a legend
  entry in the flag's words; left out of ranks, verdicts and correlations (counted); CSVs keep value and flag with an
  empty rank.

## Consequences
+ "None mapped" is distinguishable from a measured zero everywhere; UAT legends no longer collapse (per 10k: 2 → 7
  classes).
+ Any partial-coverage source can use the same property with no app change.
