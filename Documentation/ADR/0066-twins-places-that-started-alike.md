# ADR-0066: Twins: places that started alike, found by the build

**Status:** Proposed (wave 20b, 2026-12-06; owner's go "go with your recommendations", plan question 7 assumed).
Builds on ADR-0058 (links found by the build) and ADR-0057 (indicator concepts).

## Context
Wave 19's later ideas: "twins (similar places, 'same start, different paths')". Comparing two places is only fair when
they started from a similar position; readers cannot find such places by hand among 3,181 municipalities, and the
browser should not load every indicator of every place to search for them.

## Options
1. **A build-time step `twins`:** the pack declares a basis per level; the step finds each place's nearest places at a
   start year and publishes them; the web shows their paths for an indicator the reader picks.
2. Similarity in the browser over the place files: many requests per page (ADR-0064 measured 45 KB gzip per place).
3. No twins.

## Decision
- Option 1.
- **Basis:** declared by the pack per level (`ICountryPack.TwinBasis`): population (concept), density, the pack's
  `wealth` link control and at most 3 more. Never a census identity, justice, modelled, categorical or sensitive
  indicator (checked by the step; a refused basis entry is a build-report warning).
- **Start:** the pack's start year; each basis indicator at its published period nearest to it (at most the pack's
  tolerance away; the period used is published). Places missing any basis value get no twins (counted, info issue).
- **Distance:** each basis indicator as a percentile rank within the level (robust to skew and units), Euclidean
  distance, the 5 nearest places at the same level (ties by id). The distance is published, no "similarity %" word.
- **Artifact:** `twins/<CC>/<level>.json` with the basis (dataset, indicator, period used), and per place its twins and
  distances and its own basis values; contract v4 record `TwinsArtifact` with a JSON Schema. A dependent of the basis
  datasets: `--only <basis dataset>` reruns it.
- **Web:** a place-page section ("Places that started alike") listing the twins with their start values and the paths
  of one indicator the reader picks; no verdict text (ask and point, ADR-0048 amendment). Sensitive indicators: neutral
  colours and no rank. One Analytics example links into it.

## Consequences
- One more build step (seconds) and one file per level; the place page gains one on-demand request.
- A second country's pack declares its own basis, or has no twins.

## As built (wave 20b A2, 2026-12-06)
- Implemented as written; the step runs in the Links phase. RO basis: population by domicile, density, the `wealth`
  control, share aged 65+; counties + employees per 1,000 and agriculture's share of jobs (start 2012: 42 of 42);
  municipalities + living floor area per inhabitant (start 2014; employees per 1,000 left out by the main session:
  with own revenue it is the `jobs-and-revenue` family). Tolerance 1 year.
- `twins/RO/lau.json` 187 kB gzip, loaded when the place-page section nears the viewport (`whenVisible`); paths read
  from the dataset when it has ≤ 30,000 observations, else from the 5 twins' place files.
