# ADR 0127: A place's Overview shows each population once and says whom it counts

- Status: accepted (owner asked for it, 2026-12-24); choices marked assumed
- Builds on: ADR-0057 (`concept`), ADR-0078 (tabs of the place page), ADR-0029 (headline indicators)

## Context

Three blocks of values stood on the Overview: "In numbers" (counts of the data), "Headline values" (the dashboard's tiles) and "Key
values by category". The tiles existed for counties (four), the country (four) and regions (one), never for a municipality, and three of
a county's four came again among the key values. Vaslui's page gave its residents (365,977) four times, twice in one card because two
Eurostat datasets publish them, and its people by domicile (497,221) elsewhere, without a word on why the two differ.

## Decision

1. **The headline tiles are gone from the place page.** They stay on the dashboard, and Explore still opens on the first of them. The old
   address `#place-headlines` leads to the key values.
2. **The key values take one row per `concept`** as well as one per dataset (`keyMetrics`), so the same population is not picked twice; the
   freed place goes to the next figure. What changed, Over time and Side by side follow, as they read the same rule.
3. **A population says whom it counts, after its number** (`lx-population-who`, by `concept`): "registered here" (domicile), "living here"
   (residents). The indicators keep the source's names. A card with both has a line on why they differ.
4. **"In numbers" is now "How much data there is"**: it counts data, not the place (wording assumed).
5. **The country's content can name figures for a category's card** (view `key-values`, ADR-0104): Romania names live births per 1,000
   inhabitants and the share aged 65 and over (owner, 2026-12-24). They have no better side, so the score alone passes them over. A
   figure lists the datasets that have it, best first (INS for localities and counties, Eurostat for regions). They come right after
   the populations, so the Demographics card may hold four values.

## Consequences

- Side by side shows the named figures too (owner, 2026-12-24), each once, from a dataset both places are in; its populations also say whom
  they count.
- "What changed" does not read them: a village's births jump from year to year and would fill it (assumed).
- On the country's Overview unemployment and enterprises per 1,000 are no longer shown; they are in their tabs and on the dashboard.
- A new block of the Overview that prints a population puts `lx-population-who` after the value.
