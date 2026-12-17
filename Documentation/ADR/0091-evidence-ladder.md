# ADR-0091: The evidence ladder: how sure is a pattern?

**Status:** Proposed (relations wave, 2026-12-17). Builds on ADR-0058, ADR-0063, ADR-0048 amendment 2026-12-06.

## Context
The correlation reading gives r, R², ρ, outliers and the most influential place. The research on the published data
showed the checks that changed conclusions: shared per-inhabitant denominators (PNDL × Saligny per inhabitant: ρ 0.44
against 0.48 from the populations alone), controls that reveal what age hides (hospital distance × deaths: 0.28 →
0.58 holding the 75+ share), within-county reversals (hot days × ageing +0.12 across, −0.18 within), domicile
populations far above residents (Vaslui city 2.1×), and chance among thousands of pairs.

## Decision
- One pure module `shared/analytics/evidence.ts` (`weighEvidence`) and one component `lx-evidence-ladder`, used by the
  2D tab under "Reading this chart" and by the Relations tab (ADR-0090). Checks, each pass / warn / fail / info / n/a
  with its numbers: strength (ρ, 95 % interval), chance (only after a scan), linear vs rank, one place, each control
  (the links' holds / weakens / vanishes / flips), within parents (k of m and the share between parents), shared
  denominator (a shuffle of numerators that keeps the populations, fixed seed), true by definition, register
  population, earlier period, coverage, mostly zeros.
- A computed grade (`robust`, `partly`, `explained`, `fragile`, `definition`, `too-few`) from fixed rules, shown as
  a chip; never a sentence about the world. Texts say what each check measured.
- Sensitive pairs: the ladder names no place.

## Consequences
- Every pattern on the site gets the same checks; the grade can move when the data changes, never by editing.
