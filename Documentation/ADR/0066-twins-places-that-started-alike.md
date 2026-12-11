# ADR-0066: Twins: places that started alike, found by the build

**Status:** Proposed (wave 20b, 2026-12-06; owner's go "go with your recommendations"). Builds on ADR-0058 and
ADR-0057.

## Context
Comparing two places is fair only when they started from a similar position. Readers cannot find such places among
3,181 municipalities, and the browser should not load every place file to search (ADR-0064: 45 KB gzip each).

## Decision
- A build step `twins` (Links phase; a dependent of its basis datasets).
- **Basis** per level, declared by the pack (`ICountryPack.TwinBasis`): population (concept), density, the pack's
  `wealth` link control and at most 3 more. Never identity, justice, modelled, categorical or sensitive indicators (a
  refused entry is a warning).
- **Start:** the pack's start year; each basis value at its period nearest to it within the pack's tolerance (the
  period used is published). Places missing a basis value get no twins (counted, info issue).
- **Distance:** each basis indicator as a percentile rank within the level, Euclidean distance, the 5 nearest places of
  the same level (ties by id). The distance is published; no "similarity %".
- **Artifact:** `twins/<CC>/<level>.json` (`TwinsArtifact`, JSON Schema): the basis, and per place its twins, distances
  and basis values.
- **Web:** a place-page section "Places that started alike" with start values and the paths of one indicator the
  reader picks; no verdict text (ask and point); sensitive indicators neutral and unranked.

## Consequences
- One step (seconds) and one file per level; the section loads on demand.

## As built (wave 20b A2, 2026-12-06)
- Romania, tolerance 1 year: population by domicile, density, `wealth`, share aged 65+; counties add employees per
  1,000 and agriculture's share of jobs (start 2012); municipalities add living floor area per inhabitant (start
  2014; employees per 1,000 left out: with own revenue it is the `jobs-and-revenue` family).
- `twins/RO/lau.json` 187 kB gzip, loaded when the section nears the viewport; paths read from the dataset when it has
  ≤ 30,000 observations, else from the 5 twins' place files.
