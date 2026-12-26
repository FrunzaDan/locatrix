# ADR 0133: Shares with a ceiling, withheld periods, and the last sources of the plan

- Status: accepted (2026-12-26; the owner asked for the rest of Research 16 and its next candidates, the rules below are the agent's)
- Extends: ADR-0100 (themes), ADR-0132 (withheld values), ADR-0095 (colours)

## Context

The remaining sources divide one institution's count by another's, project the future, or list places in a PDF. Some of the results cannot be true: more people
connected to water than live in the county, a life expectancy that jumps because of registrations from abroad.

## Decision

- **A share above its possible maximum is withheld, never capped.** `maxValue` in a ratio drops the value and reports `derived.above-maximum`. Used by the shares of people with
  water and sewers, and by the occupancy of tourist beds.
- **`tempo-county` can withhold a place for a year or a span** (`withheld`: places, `year`, optional `toYear`, note). Vâlcea's life expectancy is withheld for 2011-2025,
  for the reason its deaths are flagged (ADR-0130). A withheld value is in the build report and in the description.
- **`sumCounties` in `eurostat-regional`** adds county values to regions and the country when Eurostat gives only counties. Only for counts.
- **Shares read by `tempo-locality`** get no zeros for missing rows and no check against a total, because neither is true for a share.
- **Projections are modelled values.** Eurostat's EUROPOP2025 is marked as a model, keeps its six variants apart, and never answers a theme step.
- **Business demography from 2021 is a dataset of its own**: the legal definition changed (Regulations 2019/2152 and 2020/1197). The older one stays.
- **"No urban area" and "no plan known" are classes**, not missing values: the source lists every place. Neither has a better side.
- **Wastewater agglomerations are placed by the SIRUTA code in the EU report**, not by name. The cost is what Romania reported, unusual amounts included.
- **Shelters are never put on a place.** The licensed services for victims of violence or trafficking count for their county and the country only, because the Ministry of Labour
  hides their addresses.
- **A total that is not the sum of its parts is withheld**: children in placement in 2022, for 22 counties and the country.
- **Children in placement are those the state allowance is paid for** (Ministry of Labour), and the dataset's title says so. The child protection authority's own count is not readable.
- **Pupils of 2025-2026 are flagged as a series break**: the Ministry of Education counts them another way.
- **The warning for the size of the place files is 1,536 MB** (was 1,024). It is a warning about hosting and build time; nothing fails at it.

## Not built

- **Mountain areas.** The text of the order is on a site whose `robots.txt` refuses this agent, and both ministries answer 403. The block is respected. Lists that only cover land
  eligible for EU payments exist; they are a different question and are left to the owner.
- **LEADER groups, children with parents abroad, a list of social services after 2023.** madr.ro, afir.ro, rndr.ro, copii.gov.ro and mmuncii.gov.ro answer 403.
- **Places short of family doctors (CNAS).** The dataset was finished but is held back: `robots.txt` of cnas.ro refuses this agent by name, and the terms ask for CNAS's agreement for any use
  that is not personal. The owner decides. It is the only source that needs a PDF reader, so no PDF library was added.

## Consequences

- Water and sewer shares are missing in the counties where the utility counts more people than the statistics office does.
- A theme step needs a value in every county, so life expectancy (no Vâlcea after 2010) and people with
  sewers (no Bucharest, above 100 %) are in no theme. School dropout and villages are.
