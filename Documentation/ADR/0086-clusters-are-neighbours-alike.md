# ADR-0086: Clusters: are neighbouring places alike?

**Status:** Proposed (analytics wave, 2026-12-11; owner: "more analytics, more correlations and findings, spicier").
Builds on ADR-0058 (links) and ADR-0048 (sensitive indicators).

## Context
Correlations ask whether two indicators move together across places; nothing asks whether a value is a *regional*
thing: whether high places sit next to high places. A map hints at it, but the eye finds patterns in noise.

## Decision
- **Neighbours (pipeline):** a step `clusters` (Links phase) finds, per level with ≥ 30 places, which places touch
  (queen contiguity: a shared boundary point; NetTopologySuite on the level's polygons). Islands are kept with no
  neighbours and counted (`clusters.islands`, info).
- **Global Moran's I (pipeline):** for every indicator the links step would test (same rules: not `sum`, observed, not
  categorical, not a band bound, latest period with ≥ 30 places; sensitive ones included, they have no direction),
  Moran's I with row-standardised weights over places with a value and ≥ 1 neighbour with a value; z-score under the
  normality assumption (Cliff and Ord) and a two-sided normal p. Deterministic, no permutations. Fixture:
  `Locatrix.Tests/Fixtures/analytics/morans-fixture.json` (same numbers in `src/UI/src/app/testing/analytics-fixtures.ts`).
- **Artifact:** `clusters/<CC>/<level>.json` (`ClustersArtifact`): sorted ids, neighbour indexes, islands, every
  indicator's I, z, p, n, sorted by z.
- **Web (Analytics tab "Clusters", keys `clind`, `cllevel`, `clperiod`, `clp`):** the "most alike neighbours" list
  from the file; for one indicator the global I with its chips (I, z, p, n, islands), a Moran scatter (value vs average
  of neighbours, standardised), local Moran (Anselin 1995) with 999 conditional permutations from a seeded generator
  (the seed from the indicator key, so a link always shows the same map), and a map of High–High, Low–Low, High–Low,
  Low–High and "not significant" at `clp` (0.05 default, or 0.01). Table and CSV with credits.
- **Ask and point:** no verdict sentence; chips only. Notes: many places tested at once (some clusters by chance),
  neighbours share history and borders, places not people. Colours: with a direction, clusters of better values green
  and of worse values red (outliers lighter); without one, high green and low yellow; sensitive indicators neutral;
  not significant pale; no data grey.

## Consequences
- One file per level (~100–200 kB for municipalities). Local clusters cost ~3 M operations in the browser for 3,181
  places × 999 permutations (well under a second).
- Neighbours can later serve "nearby places" and spatial lags elsewhere.
