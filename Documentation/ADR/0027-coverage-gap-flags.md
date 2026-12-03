# ADR-0027: Coverage gaps: "none mapped" is flagged, kept, and left out of colour classes and ranks

**Status:** Accepted (2026-12-03, owner request to fix the OSM zeros). Extends the flags of ADR-0009 (amendments of
2026-12-02 and 2026-12-03) and the colours and ranks of ADR-0015.

## Context
OpenStreetMap coverage is uneven: pharmacies are mapped in 752 of 3,181 UATs (Geofabrik extract of 2026-12-01).
`ro-osm-pharmacies` published 0 for the other 2,429, and `ro-osm-pharmacies-per-10k` a ratio of 0. Only the notes said
that a 0 means "none mapped", not "none there". The app showed those zeros as measured values: lowest class on the
maps, last ranks in tables and the dossier, points in Analytics correlations; the per-10k UAT quantiles collapsed to
two classes. The owner's rules: never show invented numbers, never hide a source problem.

## Options
1. **Replace the zeros with no value (null).** Honest about the unknown, but drops a real data point (the count *is*
   0 mapped), changes the four-column contract (values are never null) and makes "nothing mapped" look like "not
   covered by the dataset".
2. **Keep the 0 and mark it with a per-value flag the catalog describes**, with a catalog property saying what the
   flag means for display (`coverageGap`), so the app treats it without knowing any code or dataset.
3. **Hard-code it in the app** (`osm` in a dataset id or the code `unmapped`). Rejected: no dataset or country logic
   in the web app.

## Decision
Option 2.
- **Contract:** a catalog flag may have `coverageGap: true`: the code marks a value that only records that the source
  has nothing for the place, where its coverage is known to be incomplete. Optional and additive: no `schemaVersion`
  bump, older readers ignore it. Pipeline: `DatasetDraft.CoverageGapFlags` → `ObservationFlag.CoverageGap`.
- **Code:** Locatrix's own (OSM has none): `unmapped`, label "none mapped in OpenStreetMap"
  (`OsmLayers.NoneMappedFlag` / `NoneMappedLabel`). `OsmPharmacyCountBuilder` flags every 0 (any level; today 2,429
  UATs) and reports it (`osm.none-mapped`, info). The value stays 0.
- **Ratio:** ratios still do not inherit flags in general (open owner decision, ADR-0009). A `RatioDefinition` may name
  `CarriedFlags`: numerator codes that describe the ratio too. The per-10k ratio names `unmapped`, so its 2,429 zeros
  carry the flag with the numerator's catalog label and `coverageGap`. Every input flag a ratio does not carry is
  now reported (`derived.flags-not-carried`, info), never dropped without a trace.
- **Web app** (`utils/coverage-gaps.ts`, reacting to `coverageGap` only): colour classes are computed from measured
  values; gap places are drawn with the no-data fill under dark grey 45° hatching (texture, not another colour: no
  flat grey passed the palette validator against both the no-data grey and the light blue classes), with a legend
  entry in the flag's words ("None mapped in OpenStreetMap"). Ranks leave gaps out (Explore and God's Eye tables, map
  keyboard N/P and live region, dossier "not ranked", dashboard lists): a gap is never a real low. Tables show the
  value with its flag, rank "–", no better/worse verdict, and a note saying why; CSVs keep the value with `flag` and
  `flag_meaning` and an empty rank. Correlations leave gap places out and say how many. Bivariate maps classify
  measured values only and hatch places with a gap on either axis.

## Consequences
+ The reader can tell "none mapped in OpenStreetMap" from a measured zero everywhere the value is shown or used.
+ The UAT legends no longer collapse: per 10k, 2 → 7 classes (quantiles of the 752 mapped UATs); counts, 2 → 3.
+ Any future crowd-sourced or partial-coverage count can use the same flag property; the app needs no change.
− "Source flag" in the flag's hover text and "Flags set by the source" under tables are not exact for a code Locatrix
  sets; the label says what it means (wording is left to the localisation work).
− The bivariate legend has no hatched entry yet (the tooltip and the table say it).
