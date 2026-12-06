# ADR-0058: Links found by the build (`links.json`)

**Status:** Proposed (2026-12-06, wave 19). Amends ADR-0028 (correlation tabs) and ADR-0048 (forbidden pairs).

## Context
- Analytics' correlation examples are picked by hand (67 in `environments/correlation-templates.ts`), each checked on
  the published observations by a scratch script. The owner asked for "spicy" correlations and uncomfortable truths
  from the data already published; hand-picking them invites anecdotes, and nothing tells a reader whether a strong
  link is only "big places are different" or holds inside each region.
- 1,633 indicators at four levels make about a million pairs per level: too many for the browser at the municipal
  level (3,180 places, year-split files), cheap for the pipeline, which already reads every published dataset.

## Options
1. More hand-picked examples only. 2. **A pipeline step that tests every allowed pair per level and publishes the
   strongest, each with its controls and a within-group sign check; the web app lists them and opens each in the
   correlation tabs.** 3. Compute in the browser on demand (counties only; UATs too slow and too much to download).

## Decision (proposed)
- Option 2: step `links` (after the place files, a dependent of every dataset it reads; kept by fingerprint like
  `checks`, ADR-0038) writes `links.json` at the data root (`LinksArtifact`, `Locatrix.Domain/Build/Links.cs`).
- Tested indicators: published, observed (not modelled), not categorical, not a band bound, not a sum that tracks
  population (`aggregation: sum` totals are left out: they correlate with size, not with anything else), each at its
  latest period with values for at least the minimum places. Pairs: different datasets, not sharing a ratio input,
  never a forbidden pair (justice × civic, justice × identity; ADR-0048 amendment).
- Kept: |ρ| ≥ 0.5 with n ≥ 30, strongest first, a cap per level; the counts tested and above the threshold are in the
  file, so the cap is visible. Each link: r, ρ, n; partial ρ given each control of the level (size: population
  density; wealth: a value per inhabitant the country pack names); the sign of r inside each parent place with enough
  places (Simpson's paradox check).
- Verdict per control (owner, 2026-12-06): holds = same sign as ρ, |partial ρ| ≥ 0.3 and at least half of |ρ|;
  weakens = same sign, ≥ 0.3, under half; vanishes = under 0.3; flips = opposite sign, ≥ 0.3.
- Words: the list states the coefficients and what the controls and the sign check found, never a cause. Ask-and-point
  holds for every authored text.

## Consequences
- The "Links found" tab (Analytics) reads one file; a link opens Correlation 2D (or 3D with Z = the control).
- "Hard questions" examples are picked from the list and hand-checked, as before.
- A build reads every tested dataset again (time measured in the wave's report); problems go to the build report.
- Strong links between near-identical measures (two sources of one count) are expected; the "two sources" checks
  (ADR-0042) already cover those, and pairs from one dataset are left out.

## Implementation notes (wave 19, agent L; main session)
- Pairs are tested only across catalog categories; a pair with one indicator id on both sides, or |ρ| ≥ 0.95 (one
  measure twice), is left out. Same-measure families declared by the country pack (`ICountryPack.LinkFamilies`; Romania:
  `age-structure` incl. voters-by-age shares and pensioners, `farmland`, `jobs-and-revenue` because own revenue includes
  income-tax shares) are left out. Caps: 25 per category pair, 4 per indicator, 300 per level; every exclusion and cap is
  counted in the step's info issues. A population or area denominator is not a shared ratio input.
- First run in the real tree (2026-12-06): counties 290 links of 3,284 strong (31,961 pairs tested), municipalities 57
  of 124 (13,109); 94.9 MB read, step 0.8 s; `links.json` 174 KB. Counties have no within check (their parent is the
  country). Control ids `size` and `wealth`.
