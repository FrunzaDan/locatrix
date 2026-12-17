# ADR-0090: Relations: any indicator against every other, and several at once

**Status:** Proposed (relations wave, 2026-12-17). Builds on ADR-0058 (links), ADR-0087 (stand-outs), ADR-0048.

## Context
The owner (2026-12-17): people should compare whatever data they want, beyond the 2D/3D tabs and their 155
examples. Links found lists only the build's top 300 county and 65 UAT pairs; the correlation tabs load whole
datasets (1.4 GB in all), so a browser cannot set one indicator against hundreds. Research on the published data
(nine agents, `Documentation/Research/14-what-the-data-shows.md`) found that most strong pairs are counts tracking
population, that size and wealth leave age structure in (ageing index: the biggest single gain), and that about half
the indicators have a near-copy at |ρ| ≥ 0.95.

## Decision
- **Artifact** `relations/<CC>/<level>.json` (`RelationsArtifact`, step `relations`, Links phase), levels with ≥ 30
  places: the indicators the links step tests (`IndicatorPairs.NotTested` null: no counts, modelled, categorical or
  band bounds) at their latest period with ≥ 30 places, values in one place order, rounded to the indicator's
  decimals; per indicator its category, sensitivity, families, ratio inputs, whether it divides by the population, and
  an earlier period about five years before (3–10) with its values. Per place: parent, population, population by
  domicile ÷ census residents. The controls (size, wealth, age).
- **Age is a third link control** (`ICountryPack.LinkControls`, RO: `ro-ageing-index/ageing_index`): Links found
  gets a third partial ρ and verdict. Stand-outs keep size and wealth (the owner's |z| ≥ 2.5 was set on that fit).
- **Analytics tab "Relations"** (`tab=relations`), two modes, everything computed in the browser from the artifact:
  - *What goes with…* (`rind`, `rlevel`): one indicator against every allowed one; Spearman ρ, n, partial ρ per
    control, the evidence grade (ADR-0091); near-copies (|ρ| ≥ 0.95 with a listed row) folded under it; pairs true
    by definition marked, not ranked; filters by category and grade; a row opens 2D (or 3D with a control as Z).
  - *Explain…* (`rmode=explain`, `ry`, `rx` up to 6): an outcome against several indicators at once on ranks; each
    one's partial ρ given all the others and the controls, the variance the set accounts for step by step, the
    within-parent option; never "causes".
- **Rules:** forbidden pairs (justice × civic or identity) are never computed; sensitive rows show ρ and n but no
  place names; places, never people; texts ask and point, results only as computed chips.

## Consequences
- One more file per level (UATs ~208 indicators × 3,181 places); its size is measured in the build report.
- Links found and the Relations tab share one notion of "allowed pair" and "true by definition".
