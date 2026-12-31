# ADR 0144: Fewer examples, and found links that say something new

- Status: Accepted (owner, 2026-12-31)
- Amended by: ADR-0145 (one question about party and money; three more rules for Links found)
- Amends: ADR-0096 (what Links found leaves out), ADR-0058 (which links are kept)
- Builds on: ADR-0048 (sensitive pairs), ADR-0063 (examples), ADR-0092 (computed axes), ADR-0106 (breaks), [Research 18](../Research/18-correlation-review.md)

## Context

The Correlation tab had 239 written examples and Links found 542 links. The owner asked for the boring, the obvious and the funny ones to go and for the serious ones to stay, "as objectively as possible with
real data". Research 18 measured each example (other years, inside counties, at equal density, wealth and age, against shuffled amounts) and brainstormed new ones. Most examples were true by definition,
said what another one said, or vanished under one control. The same was true of many found links: men's pay and women's pay against the same thing, supermarkets drawn by volunteers against women per 100 men.

## Decision

1. **91 examples instead of 239.** An example stays when it answers a question somebody would ask and the pattern, or its absence, survives the checks. "No link where people expect one" counts as an answer.
2. **What an example must not be:** true by definition, a copy of another with a near-identical indicator, two totals that both follow population, or a pair nobody would base a decision on.
3. **Texts still ask and point.** What the checks found goes into a caveat as advice ("compare counties of one region"), never as a result.
4. **Party and corruption:** no example sets a party against investment, money or growth. The claim was tested and not supported (Research 18), and no corruption figures exist by place.
5. **Links found, six more rules**, all declared by the country pack (`LinkPairRules`) or as a threshold (`LinkScanOptions`):
   - Religion, ethnicity and mother tongue are tested against the vote, education, health, utilities and public money: what a place chooses and receives. No longer against who moves, marries, works or rents. The
     rule reads the indicator's sensitivity, not its category.
   - Near-copies (`NearCopies`): of the links between two groups only the strongest is kept. Voters' age and sex are not a group: who voted is the question there.
   - A link is left out when one control (size, wealth, age) takes away more than half of ρ. A control of a side's own family, such as the ageing index beside a share of older voters, does not count: it removes
     the side itself.
   - A census group needs 1 % of the residents for every pair, not only against the vote (owner, 2026-12-31; 0.1 % in ADR-0096). Smaller ones mark kinds of places: atheists, 0.3 %, stood for large cities.
   - Never tested: supermarkets, fuel stations, noise, crop yields.
   - Two features of nature are never set against each other (`NotTogether`).
6. **Own revenue without the income-tax shares has two breaks**, 2019 and 2023, for municipalities. The county council's fund is almost empty on its own line in 2019-2022 and full from 2023, so it most likely
   stayed in own revenue in between.

## Consequences

- The Links tab says what it leaves out, since a list chosen this way must not look like everything that was found.
- Relations and Correlation still offer every pair; only the list of found links changed.
- 2018 cannot be compared with 2024 for own revenue without the income tax, though the two may be alike: the two breaks do not cancel out by themselves.
- `civic-ballot-refusal-2019`, whose title the owner had chosen to keep on 2026-12-17, is among the examples removed (owner, 2026-12-31): inside counties almost nothing is left of its pattern.
- Four examples that were to get a better indicator would have become the same chart as another one, so they were merged into it.
- Social services were on the approved list of topics too. Their datasets share the "society" category with the census groups, and pairs inside one category are never tested, so nothing changes for them.
- The list went from 542 links to 504. Places left free are filled by the next strongest pairs. Religion and ethnicity have 18 links outside the vote (29 before), all of counties and all against the topics above.
- The thresholds are choices, not measurements.
