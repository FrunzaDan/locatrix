# ADR-0037: Place files: one published file per place with every indicator's series and its latest rank

**Status:** Accepted (2026-12-04; owner: full series). Amends ADR-0009 (a new artifact kind); builds on ADR-0015,
ADR-0027, ADR-0033, ADR-0034.

## Context
A place page needs everything about one place; the browser was downloading every dataset with a value for it (dozens
of files, tens of MB). "Rank among places of a similar size" needs population bands that are the same for everyone.
One file per place and dataset (~400,000 files) and latest-values-only (owner wants full series) were rejected.

## Decision
`places/<CC>/<level>/<id>.json` for every place at every level, contract `schema/place.schema.json`; the catalog's
`CountryInfo.places` (`{path, levels}`) points to them.
- **Step `places`**, one per country, reads the published observations one dataset at a time; a dependent of every
  dataset and boundary level (ADR-0034).
- **Content**: per dataset `periods` and per indicator `values` (as published), `flags`, `latest`; `missing` datasets;
  parent and name.
- **Latest**: rank 1 = best with a direction, else highest; coverage gaps left out of rank, percentile and average;
  ties share the better rank; percentile = (of − rank) ÷ (of − 1) × 100; country value; peers' mean.
- **Population bands**: quintiles by latest population from the pack's `PopulationIndicators`, for levels with ≥ 50
  places.
- **Neighbours**: places sharing a line in the level's polygons.
- **Credits** as in every file (ADR-0025). **Version** `yyyyMMdd-<sha8>`; unchanged files are not rewritten. Any error
  writes nothing.

## Consequences
+ A place's page is one request; ranks and bands are reproducible.
− First run (124 datasets): 3,232 files, 449 MB (88 MB gzipped), above the owner's first 200 MB limit; accepted. Now in
  the data bundle, outside git (ADR-0039).
- The web app's position-based rank can differ on ties; the file's rule wins.

## Amendments
- **2026-12-04, wave 11a, incremental place files.** Datasets not rebuilt are copied from the published files when their
  key (version + indicator ids, directions, decimals, gap flags) is unchanged; otherwise recomputed. State in
  `places/<CC>/.state.json`; full rebuild on `--only places`, a format, geography or band-input change. Output
  byte-identical to a full run. A change to how an entry is computed needs a `FormatVersion` bump.
