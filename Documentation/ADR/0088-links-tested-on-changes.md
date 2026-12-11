# ADR-0088: Links tested on changes

**Status:** Proposed (analytics wave, 2026-12-11). Amends ADR-0058.

## Context
A link across places can come from fixed traits (a mountain county is poorer and older). Whether places that *changed*
on X also changed on Y is a sharper test: fixed traits drop out.

## Decision
- For each kept link with both periods plain years: the longest span s of 3–10 years such that X at (px − s) and Y at
  (py − s) are published with ≥ 30 places having all four values. Change as the Correlation tab's change axes compute
  it (ADR-0030; `percent` needs every earlier value above 0, else the agent may use `difference` only if the tab can show
  it). Spearman ρ of the two changes, n, the periods: `IndicatorLink.Change` (`LinkChange`), null when no span qualifies.
- Report `links.change` (info): links tested on changes, skipped for periods, skipped for places.
- Web (Links found): a chip "Changes <from>→<to>: ρ, n", a verdict chip on the same footing as the controls (same
  sign and |ρ| ≥ 0.2: "moves together"; |ρ| < 0.2: "not in changes"; opposite sign: "opposite in changes"), a filter
  `lchange=1` (only links that move together), and a button that opens the Correlation tab on the two changes.
- Ask and point; no cause.
