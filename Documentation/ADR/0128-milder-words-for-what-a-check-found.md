# ADR 0128: Milder words for what a check found: a real drop to "almost vanish", one dataset is not one definition

- Status: accepted (owner took the recommendations, 2026-12-24)
- Amends: ADR-0058 (control verdicts of the links), ADR-0091 (the evidence ladder)

## Context

Reading every text of the site showed three labels of Analytics that said more than the numbers:

- "Almost vanishes" was given to every partial ρ under 0.3, so also to a link that went from 0.31 to 0.29.
- "True by definition" was the grade of any two indicators of one dataset, though two columns of one table need not have
  anything in common but the way they are counted.
- "Size" is population density. The Links tab said so, Relations did not, and Stand-outs only in its list of factors.

## Decision

1. **"Almost vanishes" needs a real drop.** Same sign: at least 0.3 and at least half of ρ holds; only one of the two weakens;
   neither almost vanishes. The other sign: turns the other way from 0.3, almost vanishes under it. ρ under 0.3 keeps its own rule
   (half of ρ). One rule in `links.ts` and `evidence-rules.ts`, held equal by `correlation-evidence.spec.ts`.
2. **The filter "holds with the controls" of Links found keeps its promise**: every partial ρ of the same sign and at least 0.3.
3. **A new grade, "From the same dataset"**, after the two definition rules: a caution, with the reason. "True by definition" stays
   for two measures of one thing, a shared input and what the shared population alone gives.
4. **In Relations such pairs stay in the folded group**, never ranked, now called "Linked by how they are made".
5. **"Size (population density)"** in Relations as in Links; the method note of the stand-outs says it too.

## Consequences

- Some pairs move from "Goes with another factor" to "Partly holds". No published number changes: the grades are computed in the browser.
- The column `true_by_definition` of the Relations download keeps its name and its values (`same-dataset`, …).
