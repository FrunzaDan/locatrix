# ADR-0058: Links found by the build (`links.json`)

**Status:** Proposed (2026-12-06, wave 19). Amends ADR-0028 (correlation tabs) and ADR-0048 (forbidden pairs).

## Context
- Correlation examples were hand-picked; the owner asked for "spicy" correlations from published data. Hand-picking
  invites anecdotes, and nothing told a reader whether a strong link is only "big places are different".
- 1,633 indicators make about a million pairs per level: too many for the browser at municipal level, cheap for the
  pipeline.

## Decision
- Step `links` (after the place files, a dependent of every dataset it reads, kept by fingerprint) writes
  `links.json` (`LinksArtifact`, `Locatrix.Domain/Build/Links.cs`).
- **Tested:** published, observed, non-categorical indicators that are not band bounds and not population-tracking sums
  (`aggregation: sum`), each at its latest period with enough places. Pairs only across catalog categories, never from
  one dataset or sharing a ratio input (a population or area denominator does not count), never a forbidden pair
  (justice × civic, justice × identity), never the same id twice or |ρ| ≥ 0.95, never within a same-measure family
  the pack declares (`ICountryPack.LinkFamilies`; Romania: `age-structure`, `farmland`, `jobs-and-revenue`, later
  `firms`).
- **Kept:** |ρ| ≥ 0.5 with n ≥ 30, strongest first, capped (25 per category pair, 4 per indicator, 300 per level);
  every exclusion and cap is counted in info issues. Each link: r, ρ, n; partial ρ given each control (`size`:
  population density; `wealth`: a per-inhabitant value the pack names); the sign of r inside each parent place
  (Simpson's paradox check; counties have none).
- **Verdict per control** (owner, 2026-12-06): holds = same sign, |partial ρ| ≥ 0.3 and ≥ half of |ρ|; weakens = same
  sign, ≥ 0.3, under half; vanishes = under 0.3; flips = opposite sign, ≥ 0.3.
- Words state coefficients and what controls found, never a cause (ask and point).

## Consequences
- The "Links found" tab reads one file; a link opens Correlation 2D (or 3D with Z = the control).
- Near-identical measures are left to the two-source checks (ADR-0042).
- As built (wave 19 L, first run 2026-12-06): counties 290 links of 3,284 strong (31,961 pairs), municipalities 57 of
  124 (13,109); 94.9 MB read, step 0.8 s; `links.json` 174 KB.
